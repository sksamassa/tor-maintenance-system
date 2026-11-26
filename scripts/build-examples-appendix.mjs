#!/usr/bin/env node
/**
 * Build Appendix 2 — the worked ТОиР examples (DR-008).
 *
 * Reads the seeded demonstration data and emits the tables the assignment asks for:
 * maintenance templates with their ordered works and resources, a plan fragment with
 * its accounting records, and recorded parameter readings with their verdicts.
 *
 * This was missing from the draft entirely: DR-008 requires worked examples, and the
 * seeded data already contains them, so generating the appendix both satisfies the
 * requirement and adds the substantive pages the note is short of.
 *
 * Run: node --env-file-if-exists=.env scripts/build-examples-appendix.mjs
 * Output: docs/report/appendix-2-examples.md
 */
import { writeFileSync, mkdirSync } from "node:fs";
import pg from "pg";

const client = new pg.Client({ connectionString: process.env.DATABASE_URL });
await client.connect();

const templates = await client.query(`
  select mt.id, mt.name, mt.target_kind, tc.name as model_name
    from maintenance_template mt
    join tor_classifier tc on tc.id = mt.classifier_id
   order by mt.id
`);

const works = await client.query(`
  select tw.template_id, tw.seq, wt.code as work_code, wt.name as work_name,
         tw.interval_days, tw.duration_hours
    from template_work tw
    join work_type wt on wt.id = tw.work_type_id
   order by tw.template_id, tw.seq
`);

const resources = await client.query(`
  select tw.template_id, tw.seq, rt.name as resource_name, rt.unit, twr.quantity
    from template_work_resource twr
    join template_work tw on tw.id = twr.template_work_id
    join resource_type rt on rt.id = twr.resource_type_id
   order by tw.template_id, tw.seq
`);

const plans = await client.query(`
  select p.id, p.period_start, p.period_end, p.state,
         i.serial_number, tc.name as model_name
    from maintenance_plan p
    join equipment_instance i on i.id = p.instance_id
    join tor_classifier tc on tc.id = i.classifier_id
   order by p.id
`);

const planWorks = await client.query(`
  select pw.plan_id, pw.seq, wt.name as work_name, pw.due_date, pw.status,
         pw.deviation_reason, pw.created_outside_template
    from plan_work pw join work_type wt on wt.id = pw.work_type_id
   order by pw.plan_id, pw.seq
`);

const executions = await client.query(`
  select we.plan_work_id, pw.plan_id, pw.seq, we.executed_at, u.display_name,
         we.note
    from work_execution we
    join plan_work pw on pw.id = we.plan_work_id
    join app_user u on u.id = we.performed_by
   order by we.id
`);

const readings = await client.query(`
  select pd.name as parameter_name, pd.unit, pr.value_num, pr.value_text,
         pr.measured_at, pr.in_tolerance, pr.violation_reason
    from parameter_reading pr join parameter_def pd on pd.id = pr.parameter_def_id
   order by pr.measured_at
`);

const faults = await client.query(`
  select ft.name as fault_name, ft.code, fr.detected_at, fr.note
    from fault_record fr join fault_type ft on ft.id = fr.fault_type_id
   order by fr.detected_at
`);
const lines = [
  "# Приложение 2. Примеры ТОР",
  "",
  "Приложение содержит данные, подготовленные для демонстрации работы приложения:",
  "шаблоны ТОР с составом работ и ресурсами, фрагмент плана с учётом выполнения и",
  "результаты контроля параметров. Данные получены из базы приложения, поэтому",
  "соответствуют тому, что отображается в интерфейсе.",
  "",
  "## Шаблоны ТОР",
  "",
];

for (const template of templates.rows) {
  const kind = template.target_kind === "component" ? "составная часть" : "модель изделия";
  lines.push(`### ${template.name}`, "");
  lines.push(`Модель изделия: ${template.model_name}. Область действия: ${kind}.`, "");
  lines.push("| № | Работа | Периодичность, дн. | Трудоёмкость, ч | Требуемые ресурсы |");
  lines.push("|---|---|---|---|---|");

  for (const work of works.rows.filter((w) => w.template_id === template.id)) {
    const required = resources.rows
      .filter((r) => r.template_id === template.id && r.seq === work.seq)
      .map((r) => `${r.resource_name} — ${r.quantity} ${r.unit}`)
      .join("; ");
    lines.push(
      `| ${work.seq} | ${work.work_name} | ${work.interval_days ?? "—"} | ${
        work.duration_hours ?? "—"
      } | ${required || "—"} |`,
    );
  }
  lines.push("");
}

lines.push("## Фрагмент плана ТОР", "");

for (const plan of plans.rows) {
  lines.push(
    `План №${plan.id} для экземпляра №${plan.serial_number} (${plan.model_name}), ` +
      `период ${plan.period_start} — ${plan.period_end}, состояние: ${plan.state}.`,
    "",
  );
  lines.push("| № | Работа | Срок | Состояние | Примечание |");
  lines.push("|---|---|---|---|---|");

  for (const work of planWorks.rows.filter((w) => w.plan_id === plan.id)) {
    const note = work.created_outside_template
      ? "внеплановая работа"
      : (work.deviation_reason ?? "");
    lines.push(`| ${work.seq} | ${work.work_name} | ${work.due_date ?? "—"} | ${work.status} | ${note} |`);
  }
  lines.push("");
}

lines.push("## Учёт выполнения работ", "");

if (executions.rows.length === 0) {
  lines.push("_Выполненные работы отсутствуют._", "");
} else {
  lines.push("| План | № работы | Фактический момент | Исполнитель | Примечание |");
  lines.push("|---|---|---|---|---|");
  for (const execution of executions.rows) {
    const moment = new Date(execution.executed_at).toISOString().slice(0, 16).replace("T", " ");
    lines.push(
      `| ${execution.plan_id} | ${execution.seq} | ${moment} | ${execution.display_name} | ${
        execution.note ?? "—"
      } |`,
    );
  }
  lines.push("");
}

lines.push("## Учёт неисправностей", "");

if (faults.rows.length === 0) {
  lines.push("_Неисправности не зафиксированы._", "");
} else {
  lines.push("| Момент выявления | Вид неисправности | Код | Примечание |");
  lines.push("|---|---|---|---|");
  for (const fault of faults.rows) {
    const moment = new Date(fault.detected_at).toISOString().slice(0, 16).replace("T", " ");
    lines.push(`| ${moment} | ${fault.fault_name} | ${fault.code} | ${fault.note ?? "—"} |`);
  }
  lines.push("");
}
lines.push("## Результаты контроля параметров", "");

if (readings.rows.length === 0) {
  lines.push("_Измерения отсутствуют._", "");
} else {
  lines.push("| Параметр | Значение | Момент | Результат контроля |");
  lines.push("|---|---|---|---|");
  for (const reading of readings.rows) {
    const value = reading.value_num ?? reading.value_text ?? "—";
    const unit = reading.unit ? ` ${reading.unit}` : "";
    const moment = new Date(reading.measured_at).toISOString().slice(0, 16).replace("T", " ");
    const verdict = reading.in_tolerance
      ? "в пределах ограничения"
      : `вне допуска: ${reading.violation_reason ?? ""}`;
    lines.push(`| ${reading.parameter_name} | ${value}${unit} | ${moment} | ${verdict} |`);
  }
  lines.push("");
}

mkdirSync("docs/report", { recursive: true });
writeFileSync("docs/report/appendix-2-examples.md", lines.join("\n"), "utf8");

console.log(`templates: ${templates.rows.length}`);
console.log(`plan works: ${planWorks.rows.length}`);
console.log(`executions: ${executions.rows.length}`);
console.log(`readings: ${readings.rows.length}`);
await client.end();

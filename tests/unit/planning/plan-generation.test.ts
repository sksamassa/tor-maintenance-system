/**
 * Tests for plan generation: applicability and due-date computation (T042).
 *
 * Generation is not in TypeScript — it is the SQL function `issue_plan()`, which selects the
 * active templates applicable to the instance's model during the period and derives each
 * work's due date from its interval. Testing it anywhere else would test a copy of the rule,
 * so these cases call the function and read the rows it produced.
 */
import assert from "node:assert/strict";
import { test } from "node:test";

import { ensureInstance, ensureModelClassifier, withRollback, type Probe } from "../../helpers/node-db.ts";

async function createWorkType(probe: Probe, code: string): Promise<number> {
  const rows = await probe.query<{ id: string }>(
    "insert into work_type (code, name, is_active) values ($1, $2, true) returning id",
    [code, `Работа ${code}`],
  );
  const row = rows[0];
  assert.ok(row, "вид работ не создан");
  return Number(row.id);
}

async function createTemplate(
  probe: Probe,
  modelId: number,
  options: {
    name: string;
    status?: string;
    validFrom?: string;
    validTo?: string | null;
  },
): Promise<number> {
  const rows = await probe.query<{ id: string }>(
    `insert into maintenance_template
       (target_kind, classifier_id, component_ref, name, version, status, valid_from, valid_to)
     values ('model', $1, null, $2, 1, $3, $4, $5)
     returning id`,
    [
      modelId,
      options.name,
      options.status ?? "active",
      options.validFrom ?? "2020-01-01",
      options.validTo ?? null,
    ],
  );
  const row = rows[0];
  assert.ok(row, "шаблон не создан");
  return Number(row.id);
}

async function addTemplateWork(
  probe: Probe,
  templateId: number,
  workTypeId: number,
  seq: number,
  intervalDays: number | null,
): Promise<void> {
  await probe.query(
    `insert into template_work (template_id, work_type_id, seq, interval_days)
     values ($1, $2, $3, $4)`,
    [templateId, workTypeId, seq, intervalDays],
  );
}

async function createDraftPlan(
  probe: Probe,
  instanceId: number,
  periodStart: string,
  periodEnd: string,
): Promise<number> {
  const rows = await probe.query<{ id: string }>(
    `insert into maintenance_plan (instance_id, period_start, period_end, state)
     values ($1, $2, $3, 'draft') returning id`,
    [instanceId, periodStart, periodEnd],
  );
  const row = rows[0];
  assert.ok(row, "план не создан");
  return Number(row.id);
}

/** Call the generator exactly as the application does. */
async function issuePlan(probe: Probe, planId: number): Promise<void> {
  await probe.query("select issue_plan($1)", [planId]);
}

test("срок работы вычисляется от начала периода по интервалу", async () => {
  await withRollback(async (probe) => {
    const modelId = await ensureModelClassifier(probe, "gen_due");
    const instanceId = await ensureInstance(probe, modelId, "gen_due");
    const templateId = await createTemplate(probe, modelId, { name: "Регламент ТО-1" });
    const first = await createWorkType(probe, "gen_wt_first");
    const second = await createWorkType(probe, "gen_wt_second");

    await addTemplateWork(probe, templateId, first, 1, null);
    await addTemplateWork(probe, templateId, second, 2, 30);

    const planId = await createDraftPlan(probe, instanceId, "2027-01-01", "2027-12-31");
    await issuePlan(probe, planId);

    const works = await probe.query<{ seq: number; due_date: string; due_interval_days: number | null }>(
      "select seq, due_date, due_interval_days from plan_work where plan_id = $1 order by seq",
      [planId],
    );

    assert.equal(works.length, 2, "сгенерировано не две работы");
    assert.deepEqual(works.map((work) => work.seq), [1, 2]);
    assert.equal(works[0]?.due_date, "2027-01-01", "работа без интервала должна быть в начале периода");
    assert.equal(works[1]?.due_date, "2027-01-31", "срок должен сдвигаться на интервал");
    assert.equal(works[1]?.due_interval_days, 30, "интервал должен сохраняться");
  });
});

test("срок не выходит за окончание периода", async () => {
  await withRollback(async (probe) => {
    const modelId = await ensureModelClassifier(probe, "gen_clamp");
    const instanceId = await ensureInstance(probe, modelId, "gen_clamp");
    const templateId = await createTemplate(probe, modelId, { name: "Долгий интервал" });
    const workTypeId = await createWorkType(probe, "gen_wt_long");

    await addTemplateWork(probe, templateId, workTypeId, 1, 3650);

    const planId = await createDraftPlan(probe, instanceId, "2027-01-01", "2027-03-31");
    await issuePlan(probe, planId);

    const works = await probe.query<{ due_date: string }>(
      "select due_date from plan_work where plan_id = $1",
      [planId],
    );
    assert.equal(works[0]?.due_date, "2027-03-31", "срок должен ограничиваться концом периода");
  });
});

test("неприменимые шаблоны не попадают в план", async () => {
  await withRollback(async (probe) => {
    const modelId = await ensureModelClassifier(probe, "gen_scope");
    const instanceId = await ensureInstance(probe, modelId, "gen_scope");

    const applicable = await createTemplate(probe, modelId, { name: "Действующий" });
    const draft = await createTemplate(probe, modelId, { name: "Черновик", status: "draft" });
    const expired = await createTemplate(probe, modelId, {
      name: "Истёкший",
      validTo: "2020-12-31",
    });

    const workTypeId = await createWorkType(probe, "gen_wt_scope");
    await addTemplateWork(probe, applicable, workTypeId, 1, null);
    await addTemplateWork(probe, draft, workTypeId, 1, null);
    await addTemplateWork(probe, expired, workTypeId, 1, null);

    const planId = await createDraftPlan(probe, instanceId, "2027-01-01", "2027-03-31");
    await issuePlan(probe, planId);

    const works = await probe.query<{ template_id: string }>(
      "select template_id from plan_work where plan_id = $1",
      [planId],
    );
    assert.equal(works.length, 1, "в план попали неприменимые шаблоны");
    assert.equal(Number(works[0]?.template_id), applicable);
  });
});

test("выпуск фиксирует снимок состава плана", async () => {
  await withRollback(async (probe) => {
    const modelId = await ensureModelClassifier(probe, "gen_snapshot");
    const instanceId = await ensureInstance(probe, modelId, "gen_snapshot");
    const templateId = await createTemplate(probe, modelId, { name: "Снимок" });
    const workTypeId = await createWorkType(probe, "gen_wt_snap");
    await addTemplateWork(probe, templateId, workTypeId, 1, null);

    const planId = await createDraftPlan(probe, instanceId, "2027-01-01", "2027-03-31");
    await issuePlan(probe, planId);

    const plan = await probe.query<{ state: string; snapshot: unknown; issued_at: string | null }>(
      "select state, normative_snapshot as snapshot, issued_at from maintenance_plan where id = $1",
      [planId],
    );
    assert.equal(plan[0]?.state, "issued");
    assert.ok(plan[0]?.issued_at, "момент выпуска не зафиксирован");
    assert.ok(Array.isArray(plan[0]?.snapshot), "снимок состава плана не сохранён");
  });
});

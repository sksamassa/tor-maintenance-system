/**
 * Integration tests for template persistence (T027).
 *
 * Covers the two rules the schema imposes on a template's composition: a work's sequence
 * number is unique within its template, and a component-level template must name its
 * component. Both are database rules, so these tests attempt the violating insert and read
 * the refusal the database produces.
 */
import assert from "node:assert/strict";
import { test } from "node:test";

import { ensureModelClassifier, withRollback, type Probe } from "../../helpers/node-db.ts";

async function createWorkType(probe: Probe, code: string, name: string): Promise<number> {
  const rows = await probe.query<{ id: string }>(
    "insert into work_type (code, name, is_active) values ($1, $2, true) returning id",
    [code, name],
  );
  const row = rows[0];
  assert.ok(row, "вид работ не создан");
  return Number(row.id);
}

async function createTemplate(
  probe: Probe,
  classifierId: number,
  name: string,
  options: { targetKind?: string; componentRef?: string | null } = {},
): Promise<number> {
  const rows = await probe.query<{ id: string }>(
    `insert into maintenance_template (target_kind, classifier_id, component_ref, name, version, status, valid_from)
     values ($1, $2, $3, $4, 1, 'draft', current_date) returning id`,
    [options.targetKind ?? "model", classifierId, options.componentRef ?? null, name],
  );
  const row = rows[0];
  assert.ok(row, "шаблон не создан");
  return Number(row.id);
}

test("работа шаблона сохраняется с порядковым номером", async () => {
  await withRollback(async (probe) => {
    const modelId = await ensureModelClassifier(probe, "tpl_ok");
    const templateId = await createTemplate(probe, modelId, "Регламент ТО-1");
    const workTypeId = await createWorkType(probe, "wt_tpl_ok", "Замена масла");

    await probe.query(
      "insert into template_work (template_id, work_type_id, seq) values ($1, $2, 1)",
      [templateId, workTypeId],
    );

    const rows = await probe.query<{ n: number }>(
      "select count(*)::int as n from template_work where template_id = $1",
      [templateId],
    );
    assert.equal(rows[0]?.n, 1);
  });
});

test("повторный порядковый номер в шаблоне отклоняется", async () => {
  await withRollback(async (probe) => {
    const modelId = await ensureModelClassifier(probe, "tpl_seq");
    const templateId = await createTemplate(probe, modelId, "Регламент с дублем");
    const first = await createWorkType(probe, "wt_seq_a", "Работа А");
    const second = await createWorkType(probe, "wt_seq_b", "Работа Б");

    const insert = "insert into template_work (template_id, work_type_id, seq) values ($1, $2, $3)";
    await probe.query(insert, [templateId, first, 1]);

    const message = await probe.rejectMessage(insert, [templateId, second, 1]);
    assert.match(message, /uq_template_work_seq|unique|уникаль/iu);
  });
});

test("шаблон уровня компонента без компонента отклоняется", async () => {
  await withRollback(async (probe) => {
    const modelId = await ensureModelClassifier(probe, "tpl_comp");

    await probe.rejectMessage(
      `insert into maintenance_template (target_kind, classifier_id, component_ref, name, version, status, valid_from)
       values ('component', $1, null, 'Компонент без ссылки', 1, 'draft', current_date)`,
      [modelId],
    ).then((message) => {
      assert.match(message, /component_ref|компонент/iu);
    });
  });
});

test("шаблон уровня модели принимается и со ссылкой на компонент", async () => {
  await withRollback(async (probe) => {
    const modelId = await ensureModelClassifier(probe, "tpl_model_comp");

    // ck_maintenance_template_component_ref requires a reference only for component-level
    // templates; a model-level template may carry one, so this insert must succeed.
    const templateId = await createTemplate(probe, modelId, "Модель со ссылкой", {
      targetKind: "model",
      componentRef: "компрессор",
    });
    assert.ok(templateId > 0);
  });
});

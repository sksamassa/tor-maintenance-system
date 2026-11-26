/**
 * Unit tests for parameter value evaluation (T056).
 *
 * The task describes a function `evaluate_parameter_value`; the implementation evaluates a
 * reading inside the trigger function `evaluate_parameter_reading()`. The rule is the same,
 * so these tests assert it where it actually lives: by inserting a reading and reading back
 * the verdict the trigger stored. Testing a name that does not exist would prove nothing.
 *
 * Cases cover every branch: inside a range, outside it, accepted by an enumeration, rejected
 * by it, and no constraint at all (Principle V requires rule evaluation to be covered).
 */
import assert from "node:assert/strict";
import { test } from "node:test";

import { ensureInstance, ensureModelClassifier, withRollback } from "../../helpers/node-db.ts";

interface Verdict {
  in_tolerance: boolean;
  violation_reason: string | null;
}

/** Insert a reading and return the verdict the trigger computed. */
async function read(
  probe: { query: (sql: string, params?: unknown[]) => Promise<unknown[]> },
  instanceId: number,
  parameterDefId: number,
  value: { num?: number; text?: string },
): Promise<Verdict> {
  const rows = (await probe.query(
    `insert into parameter_reading
       (instance_id, parameter_def_id, value_num, value_text, measured_at, source)
     values ($1, $2, $3, $4, now(), 'manual')
     returning in_tolerance, violation_reason`,
    [instanceId, parameterDefId, value.num ?? null, value.text ?? null],
  )) as Verdict[];
  assert.ok(rows[0], "триггер не вернул строку");
  return rows[0];
}

test("значение внутри диапазона признаётся допустимым", async () => {
  await withRollback(async (probe) => {
    const modelId = await ensureModelClassifier(probe, "range_in");
    const instanceId = await ensureInstance(probe, modelId, "range_in");
    const [def] = (await probe.query<{ id: string }>(
      `insert into parameter_def (classifier_id, code, name, value_type, unit)
       values ($1, 'r_in', 'Давление', 'numeric', 'МПа') returning id`,
      [modelId],
    )) as { id: string }[];
    assert.ok(def, "параметр не создан");

    await probe.query(
      `insert into parameter_constraint (parameter_def_id, kind, min_value, max_value)
       values ($1, 'range', 0.2, 0.8)`,
      [def.id],
    );

    const verdict = await read(probe, instanceId, Number(def.id), { num: 0.5 });
    assert.equal(verdict.in_tolerance, true);
    assert.equal(verdict.violation_reason, null);
  });
});

test("значение вне диапазона помечается с указанием границ", async () => {
  await withRollback(async (probe) => {
    const modelId = await ensureModelClassifier(probe, "range_out");
    const instanceId = await ensureInstance(probe, modelId, "range_out");
    const [def] = (await probe.query<{ id: string }>(
      `insert into parameter_def (classifier_id, code, name, value_type, unit)
       values ($1, 'r_out', 'Давление', 'numeric', 'МПа') returning id`,
      [modelId],
    )) as { id: string }[];
    assert.ok(def, "параметр не создан");

    await probe.query(
      `insert into parameter_constraint (parameter_def_id, kind, min_value, max_value)
       values ($1, 'range', 0.2, 0.8)`,
      [def.id],
    );

    const verdict = await read(probe, instanceId, Number(def.id), { num: 1.2 });
    assert.equal(verdict.in_tolerance, false);
    assert.match(verdict.violation_reason ?? "", /диапазон/u);
  });
});

test("значение из перечня принимается, вне перечня — отклоняется", async () => {
  await withRollback(async (probe) => {
    const modelId = await ensureModelClassifier(probe, "enum");
    const instanceId = await ensureInstance(probe, modelId, "enum");
    const [def] = (await probe.query<{ id: string }>(
      `insert into parameter_def (classifier_id, code, name, value_type)
       values ($1, 'state', 'Состояние', 'enum') returning id`,
      [modelId],
    )) as { id: string }[];
    assert.ok(def, "параметр не создан");

    await probe.query(
      `insert into parameter_constraint (parameter_def_id, kind, enum_values)
       values ($1, 'enum_set', array['норма','износ'])`,
      [def.id],
    );

    const good = await read(probe, instanceId, Number(def.id), { text: "норма" });
    assert.equal(good.in_tolerance, true);

    // An enumeration violation is a rejection, not a flag: the specification requires a
    // value outside the list to be refused outright, unlike a range breach which is stored
    // with a mark.
    await probe.expectReject(
      `insert into parameter_reading
         (instance_id, parameter_def_id, value_text, measured_at, source)
       values ($1, $2, 'течь', now(), 'manual')`,
      [instanceId, def.id],
      "не входит в перечень",
    );
  });
});

test("без ограничения любое значение допустимо", async () => {
  await withRollback(async (probe) => {
    const modelId = await ensureModelClassifier(probe, "free");
    const instanceId = await ensureInstance(probe, modelId, "free");
    const [def] = (await probe.query<{ id: string }>(
      `insert into parameter_def (classifier_id, code, name, value_type, unit)
       values ($1, 'free', 'Без ограничения', 'numeric', 'МПа') returning id`,
      [modelId],
    )) as { id: string }[];
    assert.ok(def, "параметр не создан");

    const verdict = await read(probe, instanceId, Number(def.id), { num: 999 });
    assert.equal(verdict.in_tolerance, true);
  });
});
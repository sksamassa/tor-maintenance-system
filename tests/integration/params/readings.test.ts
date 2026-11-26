/**
 * Integration tests for the parameter reading trigger (T057).
 *
 * A reading is evaluated on insert and the verdict is stored with it, so history keeps the
 * judgement that was made at the time even if the constraint is edited later. These tests
 * check the stored verdict rather than the return value.
 */
import assert from "node:assert/strict";
import { test } from "node:test";

import { ensureInstance, ensureModelClassifier, withRollback, type Probe } from "../../helpers/node-db.ts";

async function createNumericParameter(
  probe: Probe,
  modelId: number,
  code: string,
  min: number,
  max: number,
): Promise<number> {
  const rows = await probe.query<{ id: string }>(
    `insert into parameter_def (classifier_id, code, name, value_type, unit)
     values ($1, $2, 'Давление', 'numeric', 'МПа') returning id`,
    [modelId, code],
  );
  const row = rows[0];
  assert.ok(row, "параметр не создан");

  await probe.query(
    `insert into parameter_constraint (parameter_def_id, kind, min_value, max_value)
     values ($1, 'range', $2, $3)`,
    [row.id, min, max],
  );
  return Number(row.id);
}

test("вердикт сохраняется вместе с измерением", async () => {
  await withRollback(async (probe) => {
    const modelId = await ensureModelClassifier(probe, "read_store");
    const instanceId = await ensureInstance(probe, modelId, "read_store");
    const parameterId = await createNumericParameter(probe, modelId, "p_store", 0.2, 0.8);

    const rows = await probe.query<{ in_tolerance: boolean; violation_reason: string | null }>(
      `insert into parameter_reading (instance_id, parameter_def_id, value_num, measured_at, source)
       values ($1, $2, 1.5, now(), 'manual')
       returning in_tolerance, violation_reason`,
      [instanceId, parameterId],
    );
    assert.equal(rows[0]?.in_tolerance, false);

    // The stored row carries the same verdict: history is not recomputed on read.
    const stored = await probe.query<{ in_tolerance: boolean }>(
      "select in_tolerance from parameter_reading where instance_id = $1",
      [instanceId],
    );
    assert.equal(stored[0]?.in_tolerance, false);
  });
});

test("несколько измерений сохраняются как отдельные записи", async () => {
  await withRollback(async (probe) => {
    const modelId = await ensureModelClassifier(probe, "read_many");
    const instanceId = await ensureInstance(probe, modelId, "read_many");
    const parameterId = await createNumericParameter(probe, modelId, "p_many", 0.2, 0.8);

    for (const value of [0.3, 0.5, 0.7]) {
      await probe.query(
        `insert into parameter_reading (instance_id, parameter_def_id, value_num, measured_at, source)
         values ($1, $2, $3, now(), 'sensor')`,
        [instanceId, parameterId, value],
      );
    }

    const rows = await probe.query<{ n: number }>(
      "select count(*)::int as n from parameter_reading where instance_id = $1 and parameter_def_id = $2",
      [instanceId, parameterId],
    );
    assert.equal(rows[0]?.n, 3);
  });
});

test("изменение ограничения не переоценивает сохранённые измерения", async () => {
  await withRollback(async (probe) => {
    const modelId = await ensureModelClassifier(probe, "read_history");
    const instanceId = await ensureInstance(probe, modelId, "read_history");
    const parameterId = await createNumericParameter(probe, modelId, "p_history", 0.2, 0.8);

    await probe.query(
      `insert into parameter_reading (instance_id, parameter_def_id, value_num, measured_at, source)
       values ($1, $2, 0.9, now(), 'manual')`,
      [instanceId, parameterId],
    );

    // Widen the range: the old reading was judged against the old limits and stays flagged.
    await probe.query(
      "update parameter_constraint set max_value = 2.0 where parameter_def_id = $1",
      [parameterId],
    );

    const rows = await probe.query<{ in_tolerance: boolean }>(
      "select in_tolerance from parameter_reading where instance_id = $1",
      [instanceId],
    );
    assert.equal(rows[0]?.in_tolerance, false);
  });
});

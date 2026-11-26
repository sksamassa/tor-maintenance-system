/**
 * Integration tests for plan issue freezing (T043).
 *
 * The freeze is the project's central invariant: once a plan is issued, its composition must
 * not change, because the plan was issued against a snapshot of the norms. The tests prove
 * the freeze through the database's own refusals rather than through any service layer.
 */
import assert from "node:assert/strict";
import { test } from "node:test";

import { ensureInstance, ensureModelClassifier, withRollback, type Probe } from "../../helpers/node-db.ts";

async function createWorkType(probe: Probe, code: string): Promise<number> {
  const rows = await probe.query<{ id: string }>(
    "insert into work_type (code, name, is_active) values ($1, $2, true) returning id",
    [code, "Работа " + code],
  );
  const row = rows[0];
  assert.ok(row, "вид работ не создан");
  return Number(row.id);
}

async function createPlan(probe: Probe, instanceId: number): Promise<number> {
  const rows = await probe.query<{ id: string }>(
    `insert into maintenance_plan (instance_id, period_start, period_end, state)
     values ($1, current_date, current_date + 90, 'draft') returning id`,
    [instanceId],
  );
  const row = rows[0];
  assert.ok(row, "план не создан");
  return Number(row.id);
}

/** Mark the plan issued, satisfying ck_maintenance_plan_issued_fields. */
async function issuePlan(probe: Probe, planId: number): Promise<void> {
  await probe.query(
    `update maintenance_plan
        set state = 'issued',
            issued_at = now(),
            issued_by = current_setting('app.current_user_id')::bigint,
            normative_snapshot = '{}'::jsonb
      where id = $1`,
    [planId],
  );
}
test("в черновик можно добавить работу", async () => {
  await withRollback(async (probe) => {
    const modelId = await ensureModelClassifier(probe, "plan_draft");
    const instanceId = await ensureInstance(probe, modelId, "plan_draft");
    const planId = await createPlan(probe, instanceId);
    const workTypeId = await createWorkType(probe, "wt_draft");

    await probe.query(
      `insert into plan_work (plan_id, work_type_id, seq, required_resources)
       values ($1, $2, 1, '{}'::jsonb)`,
      [planId, workTypeId],
    );

    const rows = await probe.query<{ n: number }>(
      "select count(*)::int as n from plan_work where plan_id = $1",
      [planId],
    );
    assert.equal(rows[0]?.n, 1);
  });
});

test("в выпущенный план работу добавить нельзя", async () => {
  await withRollback(async (probe) => {
    const modelId = await ensureModelClassifier(probe, "plan_issued");
    const instanceId = await ensureInstance(probe, modelId, "plan_issued");
    const planId = await createPlan(probe, instanceId);
    const workTypeId = await createWorkType(probe, "wt_issued");

    await issuePlan(probe, planId);

    const message = await probe.rejectMessage(
      `insert into plan_work (plan_id, work_type_id, seq, required_resources)
       values ($1, $2, 1, '{}'::jsonb)`,
      [planId, workTypeId],
    );
    assert.match(message, /зафиксир|выпущ|изменять/iu);
  });
});

test("из выпущенного плана работу удалить нельзя", async () => {
  await withRollback(async (probe) => {
    const modelId = await ensureModelClassifier(probe, "plan_delete");
    const instanceId = await ensureInstance(probe, modelId, "plan_delete");
    const planId = await createPlan(probe, instanceId);
    const workTypeId = await createWorkType(probe, "wt_delete");

    const work = await probe.query<{ id: string }>(
      `insert into plan_work (plan_id, work_type_id, seq, required_resources)
       values ($1, $2, 1, '{}'::jsonb) returning id`,
      [planId, workTypeId],
    );
    const workId = work[0]?.id ?? "0";

    await issuePlan(probe, planId);

    const message = await probe.rejectMessage("delete from plan_work where id = $1", [workId]);
    assert.match(message, /зафиксир|выпущ|удалять/iu);

    const rows = await probe.query<{ n: number }>(
      "select count(*)::int as n from plan_work where id = $1",
      [workId],
    );
    assert.equal(rows[0]?.n, 1, "работа исчезла, хотя удаление отклонено");
  });
});

test("статус работы в выпущенном плане изменить можно", async () => {
  await withRollback(async (probe) => {
    const modelId = await ensureModelClassifier(probe, "plan_status");
    const instanceId = await ensureInstance(probe, modelId, "plan_status");
    const planId = await createPlan(probe, instanceId);
    const workTypeId = await createWorkType(probe, "wt_status");

    const work = await probe.query<{ id: string }>(
      `insert into plan_work (plan_id, work_type_id, seq, required_resources)
       values ($1, $2, 1, '{}'::jsonb) returning id`,
      [planId, workTypeId],
    );
    const workId = work[0]?.id ?? "0";
    await issuePlan(probe, planId);

    // Execution records progress by changing status; the freeze covers composition only.
    await probe.query("update plan_work set status = 'done' where id = $1", [workId]);

    const rows = await probe.query<{ status: string }>(
      "select status from plan_work where id = $1",
      [workId],
    );
    assert.equal(rows[0]?.status, "done");
  });
});

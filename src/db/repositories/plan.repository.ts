import { sql } from "kysely";

import type { PlanState, PlanWorkStatus } from "@/db/schema";
import type { Executor } from "@/db/repositories/executor";

export interface PlanRow {
  id: number;
  instance_id: number;
  period_start: string;
  period_end: string;
  state: PlanState;
  normative_snapshot: unknown | null;
  issued_at: Date | null;
  issued_by: number | null;
}

export interface PlanWorkRow {
  id: number;
  plan_id: number;
  work_type_id: number;
  template_id: number | null;
  seq: number;
  due_date: string | null;
  due_interval_days: number | null;
  required_resources: unknown;
  status: PlanWorkStatus;
  deviation_reason: string | null;
  created_outside_template: boolean;
}

export interface PlanWorkWithType extends PlanWorkRow {
  work_type_code: string;
  work_type_name: string;
}

const planColumns = [
  "id",
  "instance_id",
  "period_start",
  "period_end",
  "state",
  "normative_snapshot",
  "issued_at",
  "issued_by",
] as const;

const workColumns = [
  "id",
  "plan_id",
  "work_type_id",
  "template_id",
  "seq",
  "due_date",
  "due_interval_days",
  "required_resources",
  "status",
  "deviation_reason",
  "created_outside_template",
] as const;

export async function getById(db: Executor, id: number): Promise<PlanRow | undefined> {
  return db.selectFrom("maintenance_plan").select(planColumns).where("id", "=", id).executeTakeFirst();
}

export async function listByInstance(db: Executor, instanceId: number): Promise<PlanRow[]> {
  return db
    .selectFrom("maintenance_plan")
    .select(planColumns)
    .where("instance_id", "=", instanceId)
    .orderBy("period_start", "desc")
    .execute();
}

export interface CreatePlanInput {
  instanceId: number;
  periodStart: string;
  periodEnd: string;
}

export async function create(db: Executor, input: CreatePlanInput): Promise<PlanRow> {
  return db
    .insertInto("maintenance_plan")
    .values({
      instance_id: input.instanceId,
      period_start: input.periodStart,
      period_end: input.periodEnd,
    })
    .returning(planColumns)
    .executeTakeFirstOrThrow();
}

/**
 * Issue the plan by calling the database procedure.
 *
 * The procedure is the only place that resolves normative works; keeping that logic in
 * SQL means the application cannot accidentally re-derive due dates later.
 */
export async function issue(db: Executor, planId: number): Promise<void> {
  await sql`select issue_plan(${planId})`.execute(db);
}

export async function close(db: Executor, planId: number): Promise<PlanRow> {
  return db
    .updateTable("maintenance_plan")
    .set({ state: "closed" })
    .where("id", "=", planId)
    .returning(planColumns)
    .executeTakeFirstOrThrow();
}

/** Works that still need action before a plan may be closed. */
export async function countOpenWorks(db: Executor, planId: number): Promise<number> {
  const row = await db
    .selectFrom("plan_work")
    .select((eb) => eb.fn.countAll<string>().as("count"))
    .where("plan_id", "=", planId)
    .where("status", "in", ["planned", "emergency"])
    .executeTakeFirst();

  return Number(row?.count ?? 0);
}

export async function listWorks(db: Executor, planId: number): Promise<PlanWorkWithType[]> {
  const rows = await db
    .selectFrom("plan_work")
    .innerJoin("work_type", "work_type.id", "plan_work.work_type_id")
    .select([
      ...workColumns.map((column) => `plan_work.${column}` as const),
      "work_type.code as work_type_code",
      "work_type.name as work_type_name",
    ])
    .where("plan_work.plan_id", "=", planId)
    .orderBy("plan_work.seq", "asc")
    .execute();

  return rows as unknown as PlanWorkWithType[];
}

export interface UpdatePlanWorkInput {
  status?: PlanWorkStatus;
  deviationReason?: string | null;
  dueDate?: string | null;
}

export async function updateWork(
  db: Executor,
  planWorkId: number,
  patch: UpdatePlanWorkInput,
): Promise<PlanWorkRow | undefined> {
  const values: {
    status?: PlanWorkStatus;
    deviation_reason?: string | null;
    due_date?: string | null;
  } = {};

  if (patch.status !== undefined) {
    values.status = patch.status;
  }
  if (patch.deviationReason !== undefined) {
    values.deviation_reason = patch.deviationReason;
  }
  if (patch.dueDate !== undefined) {
    values.due_date = patch.dueDate;
  }

  if (Object.keys(values).length === 0) {
    return db
      .selectFrom("plan_work")
      .select(workColumns)
      .where("id", "=", planWorkId)
      .executeTakeFirst();
  }

  return db
    .updateTable("plan_work")
    .set(values)
    .where("id", "=", planWorkId)
    .returning(workColumns)
    .executeTakeFirst();
}

export interface AddEmergencyWorkInput {
  planId: number;
  workTypeId: number;
  note: string | null;
}

/**
 * Append an unplanned repair.
 *
 * `created_outside_template` is what the freeze trigger inspects, so this is the only
 * way a work may be added to an issued plan (FR-019).
 */
export async function addEmergencyWork(
  db: Executor,
  input: AddEmergencyWorkInput,
): Promise<PlanWorkRow> {
  const last = await db
    .selectFrom("plan_work")
    .select((eb) => eb.fn.max("seq").as("max_seq"))
    .where("plan_id", "=", input.planId)
    .executeTakeFirst();

  const seq = Number(last?.max_seq ?? 0) + 1;

  return db
    .insertInto("plan_work")
    .values({
      plan_id: input.planId,
      work_type_id: input.workTypeId,
      seq,
      status: "emergency",
      created_outside_template: true,
      deviation_reason: input.note,
    })
    .returning(workColumns)
    .executeTakeFirstOrThrow();
}
export interface PlanWorkExecution {
  plan_work_id: number;
  executed_at: Date;
  performed_by: string;
  note: string | null;
}

/** Executions of a plan's works, with the performer's name, for the planned-vs-actual view. */
export async function listExecutionsByPlan(
  db: Executor,
  planId: number,
): Promise<PlanWorkExecution[]> {
  return db
    .selectFrom("work_execution")
    .innerJoin("plan_work", "plan_work.id", "work_execution.plan_work_id")
    .innerJoin("app_user", "app_user.id", "work_execution.performed_by")
    .select([
      "work_execution.plan_work_id",
      "work_execution.executed_at",
      "work_execution.note",
      "app_user.display_name as performed_by",
    ])
    .where("plan_work.plan_id", "=", planId)
    .orderBy("work_execution.executed_at", "asc")
    .execute();
}
/**
 * Works for several plans in one query, keyed by plan id.
 *
 * The plans screen used to call listWorks once per plan. Each call is cheap but they were
 * serial in effect (N round trips for N plans), and the fix is a single IN query rather than
 * a cache or a join into the page's own query.
 */
export async function listWorksForPlans(
  db: Executor,
  planIds: number[],
): Promise<Map<number, PlanWorkWithType[]>> {
  const grouped = new Map<number, PlanWorkWithType[]>();
  if (planIds.length === 0) {
    return grouped;
  }

  const rows = await db
    .selectFrom("plan_work")
    .innerJoin("work_type", "work_type.id", "plan_work.work_type_id")
    .select([
      ...workColumns.map((column) => `plan_work.${column}` as const),
      "work_type.code as work_type_code",
      "work_type.name as work_type_name",
    ])
    .where("plan_work.plan_id", "in", planIds)
    .orderBy("plan_work.plan_id", "asc")
    .orderBy("plan_work.seq", "asc")
    .execute();

  for (const row of rows as unknown as (PlanWorkWithType & { plan_id: number })[]) {
    const existing = grouped.get(row.plan_id);
    if (existing) {
      existing.push(row);
    } else {
      grouped.set(row.plan_id, [row]);
    }
  }

  return grouped;
}

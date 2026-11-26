import type { Executor } from "@/db/repositories/executor";

export interface ExecutionRow {
  id: number;
  plan_work_id: number;
  executed_at: Date;
  performed_by: number;
  note: string | null;
}

export interface ConsumptionInput {
  resourceTypeId: number;
  quantity: number;
}

const columns = ["id", "plan_work_id", "executed_at", "performed_by", "note"] as const;

export async function getForPlanWork(
  db: Executor,
  planWorkId: number,
): Promise<ExecutionRow | undefined> {
  return db
    .selectFrom("work_execution")
    .select(columns)
    .where("plan_work_id", "=", planWorkId)
    .executeTakeFirst();
}

export interface RecordExecutionInput {
  planWorkId: number;
  executedAt: Date;
  performedBy: number;
  note: string | null;
  consumption: ConsumptionInput[];
}

/**
 * Record that a planned work was performed, together with the resources actually used.
 *
 * Both writes happen in the caller's transaction so an execution never exists without
 * its consumption rows.
 */
export async function record(
  db: Executor,
  input: RecordExecutionInput,
): Promise<ExecutionRow> {
  const execution = await db
    .insertInto("work_execution")
    .values({
      plan_work_id: input.planWorkId,
      executed_at: input.executedAt,
      performed_by: input.performedBy,
      note: input.note,
    })
    .returning(columns)
    .executeTakeFirstOrThrow();

  if (input.consumption.length > 0) {
    await db
      .insertInto("resource_consumption")
      .values(
        input.consumption.map((item) => ({
          work_execution_id: execution.id,
          resource_type_id: item.resourceTypeId,
          quantity: item.quantity,
        })),
      )
      .execute();
  }

  return execution;
}

export async function listConsumption(
  db: Executor,
  workExecutionId: number,
): Promise<{ resource_type_id: number; quantity: number }[]> {
  return db
    .selectFrom("resource_consumption")
    .select(["resource_type_id", "quantity"])
    .where("work_execution_id", "=", workExecutionId)
    .execute();
}

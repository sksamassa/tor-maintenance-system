import { withActor } from "@/db/client";
import { getDb } from "@/db/client";
import type { PlanState, PlanWorkStatus } from "@/db/schema";
import { ConflictError, NotFoundError, UnprocessableEntityError } from "@/shared/errors";
import * as executionRepo from "@/db/repositories/execution.repository";
import type { ConsumptionInput } from "@/db/repositories/execution.repository";
import * as repo from "@/db/repositories/plan.repository";

/**
 * Planning and accounting of ТОиР work (bounded context `planning`).
 *
 * The freeze invariant is enforced by the database: `issue_plan()` copies the resolved
 * normative works into `plan_work`, and a trigger refuses to add or remove planned works
 * afterwards. This service only orchestrates and maps errors — it never re-derives due
 * dates from the normative base, which is what keeps SC-004 true.
 */

export interface CreatePlanCommand {
  actorId: number;
  instanceId: number;
  periodStart: string;
  periodEnd: string;
}

export async function createPlan(command: CreatePlanCommand): Promise<repo.PlanRow> {
  if (command.periodEnd < command.periodStart) {
    throw new UnprocessableEntityError("Окончание периода не может быть раньше начала");
  }

  return withActor(command.actorId, async (trx) => {
    const instance = await trx
      .selectFrom("equipment_instance")
      .select(["id", "status"])
      .where("id", "=", command.instanceId)
      .executeTakeFirst();

    if (!instance) {
      throw new NotFoundError("Экземпляр изделия", command.instanceId);
    }
    if (instance.status === "retired") {
      throw new UnprocessableEntityError("Нельзя планировать работы для выведенного экземпляра", {
        instanceId: instance.id,
      });
    }

    return repo.create(trx, {
      instanceId: command.instanceId,
      periodStart: command.periodStart,
      periodEnd: command.periodEnd,
    });
  });
}

export async function getPlan(id: number): Promise<repo.PlanRow> {
  const plan = await repo.getById(getDb(), id);
  if (!plan) {
    throw new NotFoundError("План ТОР", id);
  }
  return plan;
}

export async function listPlansByInstance(instanceId: number): Promise<repo.PlanRow[]> {
  return repo.listByInstance(getDb(), instanceId);
}

export async function listPlanWorks(planId: number): Promise<repo.PlanWorkWithType[]> {
  return repo.listWorks(getDb(), planId);
}

/**
 * Issue a plan: resolves the applicable normative works and freezes them.
 *
 * Runs inside `withActor` because `issue_plan()` records the issuing user from the
 * session variable set by that helper.
 */
export async function issuePlan(actorId: number, planId: number): Promise<void> {
  await withActor(actorId, async (trx) => {
    const plan = await repo.getById(trx, planId);
    if (!plan) {
      throw new NotFoundError("План ТОР", planId);
    }
    if (plan.state !== "draft") {
      throw new ConflictError("План уже выпущен", { state: plan.state });
    }

    await repo.issue(trx, planId);
  });
}

export async function closePlan(actorId: number, planId: number): Promise<repo.PlanRow> {
  return withActor(actorId, async (trx) => {
    const plan = await repo.getById(trx, planId);
    if (!plan) {
      throw new NotFoundError("План ТОР", planId);
    }
    if (plan.state !== "issued") {
      throw new ConflictError("Закрыть можно только выпущенный план", { state: plan.state });
    }

    const open = await repo.countOpenWorks(trx, planId);
    if (open > 0) {
      throw new ConflictError("В плане остались незавершённые работы", { open });
    }

    return repo.close(trx, planId);
  });
}

export interface UpdatePlanWorkCommand {
  actorId: number;
  planWorkId: number;
  status?: PlanWorkStatus;
  deviationReason?: string | null;
  dueDate?: string | null;
}

export async function updatePlanWork(command: UpdatePlanWorkCommand): Promise<repo.PlanWorkRow> {
  if (
    (command.status === "deferred" || command.status === "cancelled") &&
    !command.deviationReason
  ) {
    throw new UnprocessableEntityError("Для переноса или отмены требуется причина");
  }

  return withActor(command.actorId, async (trx) => {
    const updated = await repo.updateWork(trx, command.planWorkId, {
      ...(command.status !== undefined ? { status: command.status } : {}),
      ...(command.deviationReason !== undefined
        ? { deviationReason: command.deviationReason }
        : {}),
      ...(command.dueDate !== undefined ? { dueDate: command.dueDate } : {}),
    });

    if (!updated) {
      throw new NotFoundError("Работа плана", command.planWorkId);
    }
    return updated;
  });
}

export interface AddEmergencyWorkCommand {
  actorId: number;
  planId: number;
  workTypeId: number;
  note: string | null;
}

/** Add an unplanned repair without touching the template (FR-019). */
export async function addEmergencyWork(
  command: AddEmergencyWorkCommand,
): Promise<repo.PlanWorkRow> {
  return withActor(command.actorId, async (trx) => {
    const plan = await repo.getById(trx, command.planId);
    if (!plan) {
      throw new NotFoundError("План ТОР", command.planId);
    }
    if (plan.state === "closed") {
      throw new ConflictError("Закрытый план изменить нельзя");
    }

    return repo.addEmergencyWork(trx, {
      planId: command.planId,
      workTypeId: command.workTypeId,
      note: command.note,
    });
  });
}

export type { PlanRow, PlanWorkRow, PlanWorkWithType } from "@/db/repositories/plan.repository";
export type { PlanState, PlanWorkStatus };

export interface OpenWorkOption {
  id: number;
  label: string;
}

/** Works still awaiting execution, labelled for the accounting form. */
export async function listOpenWorkOptions(): Promise<OpenWorkOption[]> {
  const rows = await getDb()
    .selectFrom("plan_work")
    .innerJoin("maintenance_plan", "maintenance_plan.id", "plan_work.plan_id")
    .innerJoin("equipment_instance", "equipment_instance.id", "maintenance_plan.instance_id")
    .innerJoin("work_type", "work_type.id", "plan_work.work_type_id")
    .select([
      "plan_work.id",
      "plan_work.seq",
      "plan_work.due_date",
      "work_type.name as work_name",
      "equipment_instance.serial_number",
    ])
    .where("plan_work.status", "in", ["planned", "emergency"])
    .where("maintenance_plan.state", "in", ["issued", "closed"])
    .orderBy("plan_work.due_date", "asc")
    .execute();

  return rows.map((row) => ({
    id: row.id,
    label: `№${row.serial_number ?? "—"} · ${row.seq}. ${row.work_name} (срок ${row.due_date ?? "—"})`,
  }));
}

export interface RecordExecutionCommand {
  actorId: number;
  planWorkId: number;
  executedAt: Date;
  note: string | null;
  consumption: ConsumptionInput[];
}

/**
 * Record that a planned work was performed, and mark it done.
 *
 * The execution row and the status change share one transaction, so a work is never
 * marked done without its accounting record (FR-017).
 */
export async function recordExecution(
  command: RecordExecutionCommand,
): Promise<executionRepo.ExecutionRow> {
  return withActor(command.actorId, async (trx) => {
    const work = await trx
      .selectFrom("plan_work")
      .select(["id", "status"])
      .where("id", "=", command.planWorkId)
      .executeTakeFirst();

    if (!work) {
      throw new NotFoundError("Работа плана", command.planWorkId);
    }
    if (work.status === "done") {
      throw new ConflictError("Работа уже отмечена как выполненная");
    }

    const execution = await executionRepo.record(trx, {
      planWorkId: command.planWorkId,
      executedAt: command.executedAt,
      performedBy: command.actorId,
      note: command.note,
      consumption: command.consumption,
    });

    await repo.updateWork(trx, command.planWorkId, { status: "done" });

    return execution;
  });
}
/**
 * A plan with its works and the recorded executions, for the planned-vs-actual view.
 *
 * Works without an execution are simply absent from the execution list; the page decides
 * how to render "planned but not done" rather than the service inventing a null record.
 */
export async function getPlanDetail(planId: number) {
  const db = getDb();
  const [plan, works, executions] = await Promise.all([
    repo.getById(db, planId),
    repo.listWorks(db, planId),
    repo.listExecutionsByPlan(db, planId),
  ]);

  if (!plan) {
    throw new NotFoundError("План ТОР", planId);
  }

  return { plan, works, executions };
}
/** Works for several plans, fetched in one query instead of one per plan. */
export async function listPlanWorksBatch(planIds: number[]) {
  return repo.listWorksForPlans(getDb(), planIds);
}

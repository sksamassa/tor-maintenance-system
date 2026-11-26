import type { TemplateStatus, TemplateTargetKind } from "@/db/schema";
import { nextSequence, orderWorks } from "@/domain/normative/ordering";
import type { Executor } from "@/db/repositories/executor";

export interface TemplateRow {
  id: number;
  target_kind: TemplateTargetKind;
  classifier_id: number;
  component_ref: string | null;
  name: string;
  version: number;
  status: TemplateStatus;
  valid_from: string;
  valid_to: string | null;
}

export interface TemplateWorkRow {
  id: number;
  template_id: number;
  work_type_id: number;
  seq: number;
  interval_days: number | null;
  duration_hours: number | null;
  note: string | null;
}

export interface TemplateWorkWithType extends TemplateWorkRow {
  work_type_code: string;
  work_type_name: string;
}

const templateColumns = [
  "id",
  "target_kind",
  "classifier_id",
  "component_ref",
  "name",
  "version",
  "status",
  "valid_from",
  "valid_to",
] as const;

const workColumns = [
  "id",
  "template_id",
  "work_type_id",
  "seq",
  "interval_days",
  "duration_hours",
  "note",
] as const;

export async function getById(db: Executor, id: number): Promise<TemplateRow | undefined> {
  return db
    .selectFrom("maintenance_template")
    .select(templateColumns)
    .where("id", "=", id)
    .executeTakeFirst();
}

export async function listByModel(db: Executor, classifierId: number): Promise<TemplateRow[]> {
  return db
    .selectFrom("maintenance_template")
    .select(templateColumns)
    .where("classifier_id", "=", classifierId)
    .orderBy("name", "asc")
    .execute();
}

export interface CreateTemplateInput {
  targetKind: TemplateTargetKind;
  classifierId: number;
  componentRef: string | null;
  name: string;
  validFrom: string;
  validTo: string | null;
}

export async function create(
  db: Executor,
  input: CreateTemplateInput,
): Promise<TemplateRow> {
  return db
    .insertInto("maintenance_template")
    .values({
      target_kind: input.targetKind,
      classifier_id: input.classifierId,
      component_ref: input.componentRef,
      name: input.name,
      valid_from: input.validFrom,
      valid_to: input.validTo,
    })
    .returning(templateColumns)
    .executeTakeFirstOrThrow();
}

export async function update(
  db: Executor,
  id: number,
  patch: { name?: string; status?: TemplateStatus; validTo?: string | null },
): Promise<TemplateRow | undefined> {
  const values: { name?: string; status?: TemplateStatus; valid_to?: string | null } = {};
  if (patch.name !== undefined) {
    values.name = patch.name;
  }
  if (patch.status !== undefined) {
    values.status = patch.status;
  }
  if (patch.validTo !== undefined) {
    values.valid_to = patch.validTo;
  }

  if (Object.keys(values).length === 0) {
    return getById(db, id);
  }

  return db
    .updateTable("maintenance_template")
    .set(values)
    .where("id", "=", id)
    .returning(templateColumns)
    .executeTakeFirst();
}

/** Works of a template in `seq` order, joined with the work classifier for display. */
export async function listWorks(
  db: Executor,
  templateId: number,
): Promise<TemplateWorkWithType[]> {
  const rows = await db
    .selectFrom("template_work")
    .innerJoin("work_type", "work_type.id", "template_work.work_type_id")
    .select([
      ...workColumns.map((column) => `template_work.${column}` as const),
      "work_type.code as work_type_code",
      "work_type.name as work_type_name",
    ])
    .where("template_work.template_id", "=", templateId)
    .orderBy("template_work.seq", "asc")
    .execute();

  return rows as unknown as TemplateWorkWithType[];
}

export interface AppendWorkInput {
  templateId: number;
  workTypeId: number;
  intervalDays: number | null;
  durationHours: number | null;
  note: string | null;
}

/**
 * Append a work at the end of the template.
 *
 * `seq` is computed from the existing rows via the shared ordering helper rather than
 * from a count, so a previously deleted position is never reused (SC-001).
 */
export async function appendWork(
  db: Executor,
  input: AppendWorkInput,
): Promise<TemplateWorkRow> {
  const existing = await db
    .selectFrom("template_work")
    .select(["id", "seq"])
    .where("template_id", "=", input.templateId)
    .execute();

  const seq = nextSequence(orderWorks(existing));

  return db
    .insertInto("template_work")
    .values({
      template_id: input.templateId,
      work_type_id: input.workTypeId,
      seq,
      interval_days: input.intervalDays,
      duration_hours: input.durationHours,
      note: input.note,
    })
    .returning(workColumns)
    .executeTakeFirstOrThrow();
}

export interface ResourceRequirementRow {
  id: number;
  template_work_id: number;
  resource_type_id: number;
  quantity: number;
  resource_code: string;
  resource_name: string;
  unit: string;
}

export async function listResources(
  db: Executor,
  templateId: number,
): Promise<ResourceRequirementRow[]> {
  const rows = await db
    .selectFrom("template_work_resource")
    .innerJoin("template_work", "template_work.id", "template_work_resource.template_work_id")
    .innerJoin("resource_type", "resource_type.id", "template_work_resource.resource_type_id")
    .select([
      "template_work_resource.id",
      "template_work_resource.template_work_id",
      "template_work_resource.resource_type_id",
      "template_work_resource.quantity",
      "resource_type.code as resource_code",
      "resource_type.name as resource_name",
      "resource_type.unit",
    ])
    .where("template_work.template_id", "=", templateId)
    .orderBy("template_work.seq", "asc")
    .execute();

  return rows as unknown as ResourceRequirementRow[];
}

export interface AddResourceInput {
  templateWorkId: number;
  resourceTypeId: number;
  quantity: number;
}

export async function addResource(
  db: Executor,
  input: AddResourceInput,
): Promise<{ id: number; quantity: number }> {
  return db
    .insertInto("template_work_resource")
    .values({
      template_work_id: input.templateWorkId,
      resource_type_id: input.resourceTypeId,
      quantity: input.quantity,
    })
    .returning(["id", "quantity"])
    .executeTakeFirstOrThrow();
}

/**
 * Count issued plans built from this template.
 *
 * The planning tables arrive in Phase 4; until then a template cannot be referenced by
 * a plan, so this returns 0. Extend it together with the plan tables (FR-009).
 */
export async function countPlanReferences(): Promise<number> {
  return Promise.resolve(0);
}

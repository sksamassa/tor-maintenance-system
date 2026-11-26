import { getDb, withActor } from "@/db/client";
import * as templateRepo from "@/db/repositories/template.repository";
import type {
  TemplateRow,
  TemplateWorkRow,
  TemplateWorkWithType,
} from "@/db/repositories/template.repository";
import * as workTypeRepo from "@/db/repositories/work-type.repository";
import type { WorkTypeRow } from "@/db/repositories/work-type.repository";
import type { TemplateStatus, TemplateTargetKind } from "@/db/schema";
import { ConflictError, NotFoundError, UnprocessableEntityError } from "@/shared/errors";

/**
 * Normative base of ТОиР (bounded context `normative`): the open classifier of works,
 * maintenance templates, their ordered works, and required resources.
 *
 * Mutations run inside `withActor` so the audit trigger can attribute them (FR-026).
 */

export interface ActorCommand {
  actorId: number;
}

export interface CreateWorkTypeCommand extends ActorCommand {
  parentId: number | null;
  code: string;
  name: string;
}

export async function createWorkType(command: CreateWorkTypeCommand): Promise<WorkTypeRow> {
  return withActor(command.actorId, async (trx) => {
    if (command.parentId !== null) {
      const parent = await workTypeRepo.getById(trx, command.parentId);
      if (!parent) {
        throw new NotFoundError("Родительский вид работ", command.parentId);
      }
    }

    return workTypeRepo.create(trx, {
      parentId: command.parentId,
      code: command.code,
      name: command.name,
    });
  });
}

export async function listWorkTypes(includeInactive = false): Promise<WorkTypeRow[]> {
  return workTypeRepo.list(getDb(), includeInactive);
}

export interface WorkTypeActionCommand extends ActorCommand {
  id: number;
}

/**
 * Delete a work type (FR-009).
 *
 * Refused with 409 when any template still references it — the caller should
 * deactivate instead, which preserves history.
 */
export async function deleteWorkType(command: WorkTypeActionCommand): Promise<void> {
  await withActor(command.actorId, async (trx) => {
    const existing = await workTypeRepo.getById(trx, command.id);
    if (!existing) {
      throw new NotFoundError("Вид работ", command.id);
    }

    const references = await workTypeRepo.countReferences(trx, command.id);
    if (references > 0) {
      throw new ConflictError(
        "Вид работ используется в шаблонах ТОР; используйте деактивацию",
        { references },
      );
    }

    await trx.deleteFrom("work_type").where("id", "=", command.id).execute();
  });
}

export async function deactivateWorkType(command: WorkTypeActionCommand): Promise<WorkTypeRow> {
  return withActor(command.actorId, async (trx) => {
    const updated = await workTypeRepo.deactivate(trx, command.id);
    if (!updated) {
      throw new NotFoundError("Вид работ", command.id);
    }
    return updated;
  });
}

export interface CreateTemplateCommand extends ActorCommand {
  targetKind: TemplateTargetKind;
  classifierId: number;
  componentRef: string | null;
  name: string;
  validFrom: string;
  validTo: string | null;
}

export async function createTemplate(command: CreateTemplateCommand): Promise<TemplateRow> {
  return withActor(command.actorId, async (trx) => {
    const model = await trx
      .selectFrom("tor_classifier")
      .select(["id", "kind", "is_active"])
      .where("id", "=", command.classifierId)
      .executeTakeFirst();

    if (!model) {
      throw new NotFoundError("Модель изделия", command.classifierId);
    }
    if (!model.is_active) {
      throw new UnprocessableEntityError("Модель изделия деактивирована", {
        classifierId: model.id,
      });
    }
    if (command.targetKind === "component" && !command.componentRef) {
      throw new UnprocessableEntityError(
        "Для шаблона составной части требуется component_ref",
      );
    }

    return templateRepo.create(trx, {
      targetKind: command.targetKind,
      classifierId: command.classifierId,
      componentRef: command.componentRef,
      name: command.name,
      validFrom: command.validFrom,
      validTo: command.validTo,
    });
  });
}

export async function getTemplate(id: number): Promise<TemplateRow | undefined> {
  return templateRepo.getById(getDb(), id);
}

export async function listTemplatesByModel(classifierId: number): Promise<TemplateRow[]> {
  return templateRepo.listByModel(getDb(), classifierId);
}

export async function listTemplateWorks(templateId: number): Promise<TemplateWorkWithType[]> {
  return templateRepo.listWorks(getDb(), templateId);
}

export interface UpdateTemplateCommand extends ActorCommand {
  id: number;
  name?: string;
  status?: TemplateStatus;
  validTo?: string | null;
}

export async function updateTemplate(command: UpdateTemplateCommand): Promise<TemplateRow> {
  return withActor(command.actorId, async (trx) => {
    const updated = await templateRepo.update(trx, command.id, {
      ...(command.name !== undefined ? { name: command.name } : {}),
      ...(command.status !== undefined ? { status: command.status } : {}),
      ...(command.validTo !== undefined ? { validTo: command.validTo } : {}),
    });

    if (!updated) {
      throw new NotFoundError("Шаблон ТОР", command.id);
    }
    return updated;
  });
}

export interface AppendWorkCommand extends ActorCommand {
  templateId: number;
  workTypeId: number;
  intervalDays: number | null;
  durationHours: number | null;
  note: string | null;
}

/** Append a work to a template. Retired templates are closed to changes. */
export async function appendTemplateWork(command: AppendWorkCommand): Promise<TemplateWorkRow> {
  return withActor(command.actorId, async (trx) => {
    const template = await templateRepo.getById(trx, command.templateId);
    if (!template) {
      throw new NotFoundError("Шаблон ТОР", command.templateId);
    }
    if (template.status === "retired") {
      throw new ConflictError("Шаблон выведен из действия; изменить состав работ нельзя", {
        templateId: template.id,
      });
    }

    const workType = await workTypeRepo.getById(trx, command.workTypeId);
    if (!workType || !workType.is_active) {
      throw new NotFoundError("Вид работ", command.workTypeId);
    }

    return templateRepo.appendWork(trx, {
      templateId: command.templateId,
      workTypeId: command.workTypeId,
      intervalDays: command.intervalDays,
      durationHours: command.durationHours,
      note: command.note,
    });
  });
}

export interface AddResourceCommand extends ActorCommand {
  templateWorkId: number;
  resourceTypeId: number;
  quantity: number;
}

export async function addTemplateWorkResource(
  command: AddResourceCommand,
): Promise<{ id: number; quantity: number }> {
  if (command.quantity <= 0) {
    throw new UnprocessableEntityError("Количество ресурса должно быть больше нуля");
  }

  return withActor(command.actorId, async (trx) => {
    const work = await trx
      .selectFrom("template_work")
      .select(["id", "template_id"])
      .where("id", "=", command.templateWorkId)
      .executeTakeFirst();

    if (!work) {
      throw new NotFoundError("Работа шаблона", command.templateWorkId);
    }

    const resource = await trx
      .selectFrom("resource_type")
      .select(["id"])
      .where("id", "=", command.resourceTypeId)
      .executeTakeFirst();

    if (!resource) {
      throw new NotFoundError("Вид ресурса", command.resourceTypeId);
    }

    return templateRepo.addResource(trx, {
      templateWorkId: command.templateWorkId,
      resourceTypeId: command.resourceTypeId,
      quantity: command.quantity,
    });
  });
}

export async function listTemplateResources(templateId: number) {
  return templateRepo.listResources(getDb(), templateId);
}

export interface ResourceTypeOption {
  id: number;
  name: string;
  unit: string;
}

/** Resource kinds a template work can require. */
export async function listResourceTypes(): Promise<ResourceTypeOption[]> {
  return getDb()
    .selectFrom("resource_type")
    .select(["id", "name", "unit"])
    .orderBy("name", "asc")
    .execute();
}

export interface TemplateWorkOption {
  id: number;
  label: string;
}

/** Every template work, labelled for a resource-entry picker. */
export async function listTemplateWorkOptions(): Promise<TemplateWorkOption[]> {
  const rows = await getDb()
    .selectFrom("template_work")
    .innerJoin("maintenance_template", "maintenance_template.id", "template_work.template_id")
    .innerJoin("work_type", "work_type.id", "template_work.work_type_id")
    .select([
      "template_work.id",
      "template_work.seq",
      "maintenance_template.name as template_name",
      "work_type.name as work_name",
    ])
    .orderBy("maintenance_template.name", "asc")
    .orderBy("template_work.seq", "asc")
    .execute();

  return rows.map((row) => ({
    id: row.id,
    label: `${row.template_name} · ${row.seq}. ${row.work_name}`,
  }));
}

import { getDb, withActor } from "@/db/client";
import * as repo from "@/db/repositories/classifier.repository";
import type { ClassifierRow } from "@/db/repositories/classifier.repository";
import type { ClassifierKind } from "@/db/schema";
import { NotFoundError, UnprocessableEntityError } from "@/shared/errors";

/**
 * Classification of ТОР objects (bounded context `objects`).
 *
 * The database owns uniqueness and hierarchy integrity; this service owns the domain
 * rules the schema cannot express, and runs every mutation inside `withActor` so the
 * audit trigger can attribute it (FR-026).
 */

export interface CreateClassifierCommand {
  actorId: number;
  parentId: number | null;
  code: string;
  name: string;
  kind: ClassifierKind;
}

/**
 * Placement rules (FR-001):
 *  - only a `class` may be a root;
 *  - `model` and `article` must not hang directly under a `class`;
 *  - an `article` must sit inside a `model`.
 */
function assertPlacement(parent: ClassifierRow | null, kind: ClassifierKind): void {
  if (parent === null) {
    if (kind !== "class") {
      throw new UnprocessableEntityError(
        "Корневым узлом классификатора может быть только класс",
        { kind },
      );
    }
    return;
  }

  if (kind === "class") {
    throw new UnprocessableEntityError("Класс не может быть вложенным узлом классификатора");
  }

  if (kind === "article" && parent.kind !== "model") {
    throw new UnprocessableEntityError("Артикул допускается только внутри модели изделия", {
      parentKind: parent.kind,
    });
  }

  if (kind === "model" && parent.kind === "class") {
    throw new UnprocessableEntityError("Модель изделия размещается внутри группы", {
      parentKind: parent.kind,
    });
  }
}

export async function createClassifier(command: CreateClassifierCommand): Promise<ClassifierRow> {
  return withActor(command.actorId, async (trx) => {
    const parent =
      command.parentId === null ? null : await repo.getById(trx, command.parentId);

    if (command.parentId !== null && !parent) {
      throw new NotFoundError("Родительский узел классификатора", command.parentId);
    }

    assertPlacement(parent ?? null, command.kind);

    return repo.create(trx, {
      parentId: command.parentId,
      code: command.code,
      name: command.name,
      kind: command.kind,
    });
  });
}

/** Read-only listing: no transaction, so no acting user is needed. */
export async function listClassifierChildren(
  parentId: number | null | undefined,
): Promise<ClassifierRow[]> {
  return repo.listChildren(getDb(), parentId);
}

export async function listClassifierSubtree(id: number): Promise<ClassifierRow[]> {
  return repo.listSubtree(getDb(), id);
}

/** Active equipment models and articles — the nodes a maintenance template can attach to. */
export async function listEquipmentModels(): Promise<ClassifierRow[]> {
  return getDb()
    .selectFrom("tor_classifier")
    .select(["id", "parent_id", "code", "name", "kind", "path", "is_active"])
    .where("kind", "in", ["model", "article"])
    .where("is_active", "=", true)
    .orderBy("name", "asc")
    .execute();
}

export interface InstanceSummary {
  id: number;
  serial_number: string | null;
  batch_ref: string | null;
  identification_type: string;
  status: string;
  model_name: string;
}

/** Instances with their model name, for planning and history screens. */
export async function listInstances(): Promise<InstanceSummary[]> {
  const rows = await getDb()
    .selectFrom("equipment_instance")
    .innerJoin("tor_classifier", "tor_classifier.id", "equipment_instance.classifier_id")
    .select([
      "equipment_instance.id",
      "equipment_instance.serial_number",
      "equipment_instance.batch_ref",
      "equipment_instance.identification_type",
      "equipment_instance.status",
      "tor_classifier.name as model_name",
    ])
    .orderBy("equipment_instance.id", "asc")
    .execute();

  return rows as unknown as InstanceSummary[];
}

export interface UpdateClassifierCommand {
  actorId: number;
  id: number;
  name?: string;
  isActive?: boolean;
}

export async function updateClassifier(command: UpdateClassifierCommand): Promise<ClassifierRow> {
  return withActor(command.actorId, async (trx) => {
    const updated = await repo.update(trx, command.id, {
      ...(command.name !== undefined ? { name: command.name } : {}),
      ...(command.isActive !== undefined ? { isActive: command.isActive } : {}),
    });

    if (!updated) {
      throw new NotFoundError("Узел классификатора", command.id);
    }
    return updated;
  });
}
/** One instance with its model, for the history screen header. */
export async function getInstanceSummary(
  id: number,
): Promise<{ id: number; serialNumber: string | null; modelName: string; status: string }> {
  const row = await getDb()
    .selectFrom("equipment_instance")
    .innerJoin("tor_classifier", "tor_classifier.id", "equipment_instance.classifier_id")
    .select([
      "equipment_instance.id",
      "equipment_instance.serial_number",
      "equipment_instance.status",
      "tor_classifier.name as model_name",
    ])
    .where("equipment_instance.id", "=", id)
    .executeTakeFirst();

  if (!row) {
    throw new NotFoundError("Экземпляр изделия", id);
  }

  return {
    id: row.id,
    serialNumber: row.serial_number,
    modelName: row.model_name,
    status: row.status,
  };
}

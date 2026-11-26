import type { Executor } from "@/db/repositories/executor";

export interface WorkTypeRow {
  id: number;
  parent_id: number | null;
  code: string;
  name: string;
  is_active: boolean;
}

const columns = ["id", "parent_id", "code", "name", "is_active"] as const;

export async function list(db: Executor, includeInactive = false): Promise<WorkTypeRow[]> {
  let query = db.selectFrom("work_type").select(columns);
  if (!includeInactive) {
    query = query.where("is_active", "=", true);
  }
  return query.orderBy("code", "asc").execute();
}

export async function getById(db: Executor, id: number): Promise<WorkTypeRow | undefined> {
  return db.selectFrom("work_type").select(columns).where("id", "=", id).executeTakeFirst();
}

export interface CreateWorkTypeInput {
  parentId: number | null;
  code: string;
  name: string;
}

export async function create(db: Executor, input: CreateWorkTypeInput): Promise<WorkTypeRow> {
  return db
    .insertInto("work_type")
    .values({ parent_id: input.parentId, code: input.code, name: input.name })
    .returning(columns)
    .executeTakeFirstOrThrow();
}

export async function update(
  db: Executor,
  id: number,
  patch: { name?: string; isActive?: boolean },
): Promise<WorkTypeRow | undefined> {
  const values: { name?: string; is_active?: boolean } = {};
  if (patch.name !== undefined) {
    values.name = patch.name;
  }
  if (patch.isActive !== undefined) {
    values.is_active = patch.isActive;
  }

  if (Object.keys(values).length === 0) {
    return getById(db, id);
  }

  return db
    .updateTable("work_type")
    .set(values)
    .where("id", "=", id)
    .returning(columns)
    .executeTakeFirst();
}

/**
 * How many normative records reference this work type.
 *
 * Only `template_work` exists so far; the planning tables are added in Phase 4 and
 * this function must be extended then, otherwise FR-009's guard silently weakens.
 */
export async function countReferences(db: Executor, id: number): Promise<number> {
  const row = await db
    .selectFrom("template_work")
    .select((eb) => eb.fn.countAll<string>().as("count"))
    .where("work_type_id", "=", id)
    .executeTakeFirst();

  return Number(row?.count ?? 0);
}

/** Refuse deletion; deactivation is the supported lifecycle step (FR-009). */
export async function deactivate(db: Executor, id: number): Promise<WorkTypeRow | undefined> {
  return update(db, id, { isActive: false });
}

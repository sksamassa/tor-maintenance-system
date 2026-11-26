import type { ClassifierKind } from "@/db/schema";
import type { Executor } from "@/db/repositories/executor";

export interface ClassifierRow {
  id: number;
  parent_id: number | null;
  code: string;
  name: string;
  kind: ClassifierKind;
  path: string;
  is_active: boolean;
}

const columns = ["id", "parent_id", "code", "name", "kind", "path", "is_active"] as const;

/** Root nodes plus the children of one node, or all nodes when `parentId` is undefined. */
export async function listChildren(
  db: Executor,
  parentId: number | null | undefined,
): Promise<ClassifierRow[]> {
  let query = db.selectFrom("tor_classifier").select(columns);

  if (parentId === null) {
    query = query.where("parent_id", "is", null);
  } else if (parentId !== undefined) {
    query = query.where("parent_id", "=", parentId);
  }

  return query.orderBy("code", "asc").execute();
}

/** Every node in the subtree rooted at `id`, including the root itself. */
export async function listSubtree(db: Executor, id: number): Promise<ClassifierRow[]> {
  const root = await getById(db, id);
  if (!root) {
    return [];
  }

  return db
    .selectFrom("tor_classifier")
    .select(columns)
    .where("path", "@>", root.path)
    .orderBy("path", "asc")
    .execute();
}

export async function getById(db: Executor, id: number): Promise<ClassifierRow | undefined> {
  return db
    .selectFrom("tor_classifier")
    .select(columns)
    .where("id", "=", id)
    .executeTakeFirst();
}

export interface CreateClassifierInput {
  parentId: number | null;
  code: string;
  name: string;
  kind: ClassifierKind;
}

/**
 * Insert a node. `path` is computed by the database trigger, so it is not passed in.
 */
export async function create(
  db: Executor,
  input: CreateClassifierInput,
): Promise<ClassifierRow> {
  return db
    .insertInto("tor_classifier")
    .values({
      parent_id: input.parentId,
      code: input.code,
      name: input.name,
      kind: input.kind,
    })
    .returning(columns)
    .executeTakeFirstOrThrow();
}

export interface UpdateClassifierInput {
  name?: string;
  isActive?: boolean;
}

export async function update(
  db: Executor,
  id: number,
  patch: UpdateClassifierInput,
): Promise<ClassifierRow | undefined> {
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
    .updateTable("tor_classifier")
    .set(values)
    .where("id", "=", id)
    .returning(columns)
    .executeTakeFirst();
}

/** Ancestor chain of a node, nearest first. Used to enforce "article needs a model". */
export async function ancestorsOf(db: Executor, id: number): Promise<ClassifierRow[]> {
  const node = await getById(db, id);
  if (!node) {
    return [];
  }

  return db
    .selectFrom("tor_classifier")
    .select(columns)
    .where("path", "<@", node.path)
    .where("id", "!=", node.id)
    .orderBy("path", "desc")
    .execute();
}

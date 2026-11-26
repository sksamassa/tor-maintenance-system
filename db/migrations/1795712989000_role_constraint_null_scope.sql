-- Migration: make the role-constraint uniqueness hold when scope_id is NULL.
--
-- The original constraint `(role_id, scope_kind, scope_id, expression)` does not prevent
-- duplicates when `scope_id` is NULL, because NULL is never equal to NULL in a UNIQUE
-- constraint. A constraint applying to the whole scope therefore could be inserted
-- repeatedly, and the seed did exactly that on every run.
--
-- Fixed with `NULLS NOT DISTINCT` (PostgreSQL 15+), which treats two NULLs as equal for
-- uniqueness. Duplicate rows are removed first, keeping the earliest of each group.
--
-- Rollback path: restores the weaker constraint. Duplicates could reappear, so the
-- rollback section also removes them — the constraint alone cannot keep them out.

-- Up Migration

DELETE FROM role_constraint rc
      WHERE rc.id NOT IN (
        SELECT min(keeper.id)
          FROM role_constraint keeper
         GROUP BY keeper.role_id, keeper.scope_kind, keeper.scope_id, keeper.expression
      );

ALTER TABLE role_constraint DROP CONSTRAINT uq_role_constraint;

ALTER TABLE role_constraint
  ADD CONSTRAINT uq_role_constraint
  UNIQUE NULLS NOT DISTINCT (role_id, scope_kind, scope_id, expression);

COMMENT ON CONSTRAINT uq_role_constraint ON role_constraint IS
  'Одно и то же ограничение не дублируется для роли и области; NULL-область считается равной самой себе.';

-- Down Migration

DELETE FROM role_constraint rc
      WHERE rc.id NOT IN (
        SELECT min(keeper.id)
          FROM role_constraint keeper
         GROUP BY keeper.role_id, keeper.scope_kind, keeper.scope_id, keeper.expression
      );

ALTER TABLE role_constraint DROP CONSTRAINT uq_role_constraint;

ALTER TABLE role_constraint
  ADD CONSTRAINT uq_role_constraint
  UNIQUE (role_id, scope_kind, scope_id, expression);

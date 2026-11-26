-- A role assignment in the whole scope has scope_id NULL, and UNIQUE treats NULLs as
-- distinct: the same person could hold the same role in the same scope twice. role_constraint
-- was fixed this way earlier; this brings role_assignment in line.

ALTER TABLE role_assignment DROP CONSTRAINT uq_role_assignment;

ALTER TABLE role_assignment
  ADD CONSTRAINT uq_role_assignment
  UNIQUE NULLS NOT DISTINCT (role_id, user_id, scope_kind, scope_id);

-- Down Migration
ALTER TABLE role_assignment DROP CONSTRAINT uq_role_assignment;

ALTER TABLE role_assignment
  ADD CONSTRAINT uq_role_assignment
  UNIQUE (role_id, user_id, scope_kind, scope_id);
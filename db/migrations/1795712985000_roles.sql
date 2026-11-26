-- Migration: application roles and their assignment to users.
--
-- This is the minimum needed for authorization to work: the session carries role codes
-- resolved from these tables, and every write route checks them. Scope columns are
-- present so the full organization model (Phase 6) can build on them rather than
-- replacing them.
--
-- NOTE for Phase 6: T072 must ALTER this schema (role_constraint, org_variant,
-- org_variant_role), not create role/role_assignment again.
--
-- Rollback path: dropping these tables removes all authorization data; every write
-- endpoint then denies everyone, which is fail-closed.

-- Up Migration

CREATE TYPE org_scope_kind AS ENUM ('work_class', 'equipment', 'storage_system');
COMMENT ON TYPE org_scope_kind IS
  'Область действия роли: класс работ, оборудование, система хранения данных.';

CREATE TABLE role (
  id        bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  code      text NOT NULL,
  name      text NOT NULL,
  is_active boolean NOT NULL DEFAULT true,
  CONSTRAINT uq_role_code UNIQUE (code),
  CONSTRAINT ck_role_code_not_blank CHECK (length(btrim(code)) > 0),
  CONSTRAINT ck_role_name_not_blank CHECK (length(btrim(name)) > 0)
);

COMMENT ON TABLE role IS 'Роль исполнителя в системе ТОР.';
COMMENT ON COLUMN role.id IS 'Суррогатный первичный ключ.';
COMMENT ON COLUMN role.code IS
  'Машинный код роли (admin, methodologist, engineer, planner, executor).';
COMMENT ON COLUMN role.name IS 'Наименование роли.';
COMMENT ON COLUMN role.is_active IS 'Признак действующей роли.';
COMMENT ON CONSTRAINT uq_role_code ON role IS 'Код роли уникален.';

CREATE TABLE role_assignment (
  id         bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  role_id    bigint NOT NULL REFERENCES role (id) ON DELETE CASCADE,
  user_id    bigint NOT NULL REFERENCES app_user (id) ON DELETE CASCADE,
  scope_kind org_scope_kind NOT NULL DEFAULT 'work_class',
  scope_id   bigint,
  valid_from date NOT NULL DEFAULT current_date,
  valid_to   date,
  CONSTRAINT ck_role_assignment_validity CHECK (valid_to IS NULL OR valid_to >= valid_from),
  CONSTRAINT uq_role_assignment UNIQUE (role_id, user_id, scope_kind, scope_id)
);

COMMENT ON TABLE role_assignment IS 'Назначение исполнителя на роль.';
COMMENT ON COLUMN role_assignment.id IS 'Суррогатный первичный ключ.';
COMMENT ON COLUMN role_assignment.role_id IS 'Назначенная роль.';
COMMENT ON COLUMN role_assignment.user_id IS 'Пользователь, получивший роль.';
COMMENT ON COLUMN role_assignment.scope_kind IS 'Область действия назначения.';
COMMENT ON COLUMN role_assignment.scope_id IS 'Идентификатор объекта области действия.';
COMMENT ON COLUMN role_assignment.valid_from IS 'Начало срока действия назначения.';
COMMENT ON COLUMN role_assignment.valid_to IS 'Окончание срока действия; NULL — бессрочно.';
COMMENT ON CONSTRAINT uq_role_assignment ON role_assignment IS
  'Одна и та же роль не назначается пользователю дважды в одной области.';

-- Down Migration

DROP TABLE IF EXISTS role_assignment;
DROP TABLE IF EXISTS role;
DROP TYPE IF EXISTS org_scope_kind;

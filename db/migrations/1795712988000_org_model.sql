-- Migration: organization model — role constraints, organization variants, assignment validator.
--
-- Implements T072 and T073: the tables that let the ТОР model be tailored to a specific
-- organisation, and the validator that refuses an assignment contradicting those limits
-- (FR-022, FR-023, SC-005).
--
-- The constraint expression is deliberately a restricted grammar rather than a general
-- DSL: `max_assignments:<n>`, `requires_role:<code>`, `forbid_role:<code>`. Anything
-- else is refused by the validator instead of being silently ignored — a constraint the
-- system cannot enforce is worse than no constraint, because it looks like protection.
--
-- Rollback path: the validator stops running, so assignments that the constraints
-- forbade become possible again. Data is not deleted, so re-applying restores the
-- behaviour without repair.

-- Up Migration

CREATE TABLE role_constraint (
  id         bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  role_id    bigint NOT NULL REFERENCES role (id) ON DELETE CASCADE,
  scope_kind org_scope_kind NOT NULL,
  scope_id   bigint,
  expression text NOT NULL,
  CONSTRAINT ck_role_constraint_expression_not_blank
    CHECK (length(btrim(expression)) > 0),
  CONSTRAINT uq_role_constraint UNIQUE (role_id, scope_kind, scope_id, expression)
);

COMMENT ON TABLE role_constraint IS
  'Ограничение на назначение роли: условие, которому должно удовлетворять назначение.';
COMMENT ON COLUMN role_constraint.id IS 'Суррогатный первичный ключ.';
COMMENT ON COLUMN role_constraint.role_id IS 'Роль, к которой относится ограничение.';
COMMENT ON COLUMN role_constraint.scope_kind IS 'Область действия ограничения.';
COMMENT ON COLUMN role_constraint.scope_id IS
  'Идентификатор объекта области действия; NULL — ограничение на всю область данного вида.';
COMMENT ON COLUMN role_constraint.expression IS
  'Выражение ограничения: max_assignments:<n>, requires_role:<код>, forbid_role:<код>.';
COMMENT ON CONSTRAINT uq_role_constraint ON role_constraint IS
  'Одно и то же ограничение не дублируется для роли и области.';

CREATE TABLE org_variant (
  id        bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  code      text NOT NULL,
  name      text NOT NULL,
  is_active boolean NOT NULL DEFAULT true,
  CONSTRAINT uq_org_variant_code UNIQUE (code),
  CONSTRAINT ck_org_variant_code_not_blank CHECK (length(btrim(code)) > 0),
  CONSTRAINT ck_org_variant_name_not_blank CHECK (length(btrim(name)) > 0)
);

COMMENT ON TABLE org_variant IS
  'Вариант организации работ по ТОР: набор ролей, применяемый при внедрении.';
COMMENT ON COLUMN org_variant.id IS 'Суррогатный первичный ключ.';
COMMENT ON COLUMN org_variant.code IS 'Машинный код варианта.';
COMMENT ON COLUMN org_variant.name IS 'Наименование варианта организации работ.';
COMMENT ON COLUMN org_variant.is_active IS 'Признак применяемого варианта.';

CREATE TABLE org_variant_role (
  id             bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  org_variant_id bigint NOT NULL REFERENCES org_variant (id) ON DELETE CASCADE,
  role_id        bigint NOT NULL REFERENCES role (id) ON DELETE RESTRICT,
  CONSTRAINT uq_org_variant_role UNIQUE (org_variant_id, role_id)
);

COMMENT ON TABLE org_variant_role IS
  'Состав ролей варианта организации работ.';
COMMENT ON COLUMN org_variant_role.id IS 'Суррогатный первичный ключ.';
COMMENT ON COLUMN org_variant_role.org_variant_id IS 'Вариант организации работ.';
COMMENT ON COLUMN org_variant_role.role_id IS 'Роль, входящая в состав варианта.';

CREATE FUNCTION check_role_assignment() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  constraint_row record;
  role_code text;
  other_code text;
  active_count integer;
BEGIN
  SELECT code INTO role_code FROM role WHERE id = NEW.role_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Назначаемая роль не найдена (id=%)', NEW.role_id;
  END IF;

  FOR constraint_row IN
    SELECT rc.id, rc.expression
      FROM role_constraint rc
     WHERE rc.role_id = NEW.role_id
       AND rc.scope_kind = NEW.scope_kind
       AND (rc.scope_id IS NULL OR rc.scope_id = NEW.scope_id)
  LOOP
    IF constraint_row.expression LIKE 'max_assignments:%' THEN
      IF substring(constraint_row.expression FROM 17) !~ '^[0-9]+$' THEN
        RAISE EXCEPTION 'Ограничение % содержит некорректное количество: %',
          constraint_row.id, constraint_row.expression;
      END IF;

      SELECT count(*) INTO active_count
        FROM role_assignment ra
       WHERE ra.role_id = NEW.role_id
         AND ra.scope_kind = NEW.scope_kind
         AND ra.scope_id IS NOT DISTINCT FROM NEW.scope_id
         AND ra.id IS DISTINCT FROM NEW.id
         AND (ra.valid_to IS NULL OR ra.valid_to >= current_date);

      IF active_count >= substring(constraint_row.expression FROM 17)::integer THEN
        RAISE EXCEPTION
          'Назначение нарушает ограничение % (роль %): %',
          constraint_row.id, role_code, constraint_row.expression;
      END IF;

    ELSIF constraint_row.expression LIKE 'requires_role:%' THEN
      other_code := substring(constraint_row.expression FROM 15);

      IF NOT EXISTS (
        SELECT 1
          FROM role_assignment ra
          JOIN role r ON r.id = ra.role_id
         WHERE ra.user_id = NEW.user_id
           AND r.code = other_code
           AND (ra.valid_to IS NULL OR ra.valid_to >= current_date)
      ) THEN
        RAISE EXCEPTION
          'Назначение нарушает ограничение % (роль %): % — пользователь не имеет роли %',
          constraint_row.id, role_code, constraint_row.expression, other_code;
      END IF;

    ELSIF constraint_row.expression LIKE 'forbid_role:%' THEN
      other_code := substring(constraint_row.expression FROM 13);

      IF EXISTS (
        SELECT 1
          FROM role_assignment ra
          JOIN role r ON r.id = ra.role_id
         WHERE ra.user_id = NEW.user_id
           AND r.code = other_code
           AND ra.id IS DISTINCT FROM NEW.id
           AND (ra.valid_to IS NULL OR ra.valid_to >= current_date)
      ) THEN
        RAISE EXCEPTION
          'Назначение нарушает ограничение % (роль %): % — пользователь уже имеет роль %',
          constraint_row.id, role_code, constraint_row.expression, other_code;
      END IF;

    ELSE
      RAISE EXCEPTION 'Ограничение % имеет неизвестную форму выражения: %',
        constraint_row.id, constraint_row.expression;
    END IF;
  END LOOP;

  RETURN NEW;
END;
$$;

COMMENT ON FUNCTION check_role_assignment() IS
  'Проверяет назначение роли по ограничениям и отказывает при их нарушении (FR-023).';

CREATE TRIGGER trg_check_role_assignment
  BEFORE INSERT OR UPDATE ON role_assignment
  FOR EACH ROW EXECUTE FUNCTION check_role_assignment();

-- Down Migration

DROP TRIGGER IF EXISTS trg_check_role_assignment ON role_assignment;
DROP FUNCTION IF EXISTS check_role_assignment();
DROP TABLE IF EXISTS org_variant_role;
DROP TABLE IF EXISTS org_variant;
DROP TABLE IF EXISTS role_constraint;

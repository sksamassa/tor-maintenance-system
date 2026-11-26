-- Migration: allow unplanned (emergency) work on an issued plan.
--
-- The original freeze guard refused every INSERT on a non-draft plan, which also
-- blocked FR-019: an authorized user must be able to add an unplanned repair without
-- altering the template. Emergency rows are marked `created_outside_template`, so the
-- two cases are distinguishable.
--
-- The freeze still holds for normative work: rows derived from templates can neither be
-- added nor removed once the plan is issued.
--
-- Rollback path: restore the previous function body (reject all INSERT/DELETE).

-- Up Migration

CREATE OR REPLACE FUNCTION guard_issued_plan_works() RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  v_state plan_state;
BEGIN
  IF TG_OP = 'DELETE' THEN
    SELECT state INTO v_state FROM maintenance_plan WHERE id = OLD.plan_id;
    IF v_state IS NOT NULL AND v_state <> 'draft' THEN
      RAISE EXCEPTION 'Состав выпущенного или закрытого плана изменять нельзя'
        USING ERRCODE = 'object_not_in_prerequisite_state';
    END IF;
    RETURN OLD;
  END IF;

  -- INSERT: allowed for emergency work, even on an issued plan (FR-019).
  IF NEW.created_outside_template THEN
    RETURN NEW;
  END IF;

  SELECT state INTO v_state FROM maintenance_plan WHERE id = NEW.plan_id;
  IF v_state IS NOT NULL AND v_state <> 'draft' THEN
    RAISE EXCEPTION 'Состав выпущенного или закрытого плана изменять нельзя'
      USING ERRCODE = 'object_not_in_prerequisite_state';
  END IF;

  RETURN NEW;
END;
$$;

COMMENT ON FUNCTION guard_issued_plan_works() IS
  'Запрещает изменять состав выпущенного плана, кроме добавления внеплановых работ (FR-019).';

-- Down Migration

CREATE OR REPLACE FUNCTION guard_issued_plan_works() RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  v_state plan_state;
BEGIN
  SELECT state INTO v_state FROM maintenance_plan WHERE id = COALESCE(NEW.plan_id, OLD.plan_id);
  IF v_state IS NOT NULL AND v_state <> 'draft' THEN
    RAISE EXCEPTION 'Состав выпущенного или закрытого плана изменять нельзя'
      USING ERRCODE = 'object_not_in_prerequisite_state';
  END IF;
  RETURN COALESCE(NEW, OLD);
END;
$$;

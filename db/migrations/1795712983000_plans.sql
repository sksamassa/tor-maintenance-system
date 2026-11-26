-- Migration: planning and accounting of ТОР work.
--
-- The central invariant (FR-010, SC-004): once a plan is issued, a later change to the
-- normative base must not alter it. This is achieved structurally — issuing copies the
-- resolved works into plan_work, so the issued plan has no remaining join to the
-- normative tables, and a trigger forbids adding or removing plan_work rows afterwards.
--
-- Rollback path: dropping these tables discards plans and their accounting history.

-- Up Migration

CREATE TYPE plan_state AS ENUM ('draft', 'issued', 'closed');
COMMENT ON TYPE plan_state IS
  'Состояние плана ТОР: черновик, выпущенный (зафиксированный), закрытый.';

CREATE TYPE plan_work_status AS ENUM ('planned', 'done', 'deferred', 'cancelled', 'emergency');
COMMENT ON TYPE plan_work_status IS
  'Состояние работы в плане; emergency — внеплановый (аварийный) ремонт.';

CREATE TABLE maintenance_plan (
  id                 bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  instance_id        bigint NOT NULL REFERENCES equipment_instance (id) ON DELETE RESTRICT,
  period_start       date NOT NULL,
  period_end         date NOT NULL,
  state              plan_state NOT NULL DEFAULT 'draft',
  normative_snapshot jsonb,
  issued_at          timestamptz,
  issued_by          bigint REFERENCES app_user (id) ON DELETE RESTRICT,
  CONSTRAINT ck_maintenance_plan_period_order CHECK (period_end >= period_start),
  CONSTRAINT ck_maintenance_plan_issued_fields CHECK (
    (state = 'draft' AND issued_at IS NULL) OR (state <> 'draft' AND issued_at IS NOT NULL)
  )
);

COMMENT ON TABLE maintenance_plan IS
  'План ТОР: состав и сроки работ для экземпляра изделия на период.';
COMMENT ON COLUMN maintenance_plan.id IS 'Суррогатный первичный ключ.';
COMMENT ON COLUMN maintenance_plan.instance_id IS 'Экземпляр изделия, для которого составлен план.';
COMMENT ON COLUMN maintenance_plan.period_start IS 'Начало планируемого периода.';
COMMENT ON COLUMN maintenance_plan.period_end IS 'Окончание планируемого периода.';
COMMENT ON COLUMN maintenance_plan.state IS 'Состояние плана.';
COMMENT ON COLUMN maintenance_plan.normative_snapshot IS
  'Снимок нормативного состояния на момент выпуска; дальнейшие изменения нормативов его не затрагивают.';
COMMENT ON COLUMN maintenance_plan.issued_at IS 'Момент выпуска плана.';
COMMENT ON COLUMN maintenance_plan.issued_by IS 'Пользователь, выпустивший план.';
COMMENT ON CONSTRAINT ck_maintenance_plan_period_order ON maintenance_plan IS
  'Окончание периода не может быть раньше начала.';
COMMENT ON CONSTRAINT ck_maintenance_plan_issued_fields ON maintenance_plan IS
  'Дата выпуска заполнена тогда и только тогда, когда план выпущен.';

CREATE TABLE plan_work (
  id                       bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  plan_id                  bigint NOT NULL REFERENCES maintenance_plan (id) ON DELETE CASCADE,
  work_type_id             bigint NOT NULL REFERENCES work_type (id) ON DELETE RESTRICT,
  template_id              bigint REFERENCES maintenance_template (id) ON DELETE RESTRICT,
  seq                      integer NOT NULL,
  due_date                 date,
  due_interval_days        integer,
  required_resources       jsonb NOT NULL DEFAULT '[]'::jsonb,
  status                   plan_work_status NOT NULL DEFAULT 'planned',
  deviation_reason         text,
  created_outside_template boolean NOT NULL DEFAULT false,
  CONSTRAINT ck_plan_work_seq_positive CHECK (seq > 0),
  CONSTRAINT ck_plan_work_deviation_reason CHECK (
    status NOT IN ('deferred', 'cancelled') OR deviation_reason IS NOT NULL
  ),
  CONSTRAINT uq_plan_work_seq UNIQUE (plan_id, seq)
);

COMMENT ON TABLE plan_work IS
  'Работа плана ТОР с зафиксированным сроком и требуемыми ресурсами.';
COMMENT ON COLUMN plan_work.id IS 'Суррогатный первичный ключ.';
COMMENT ON COLUMN plan_work.plan_id IS 'План, которому принадлежит работа.';
COMMENT ON COLUMN plan_work.work_type_id IS 'Вид работ по классификатору работ ТОР.';
COMMENT ON COLUMN plan_work.template_id IS 'Шаблон, из которого получена работа.';
COMMENT ON COLUMN plan_work.seq IS 'Позиция работы в плане.';
COMMENT ON COLUMN plan_work.due_date IS 'Срок выполнения работы.';
COMMENT ON COLUMN plan_work.due_interval_days IS 'Периодичность, действовавшая на момент выпуска.';
COMMENT ON COLUMN plan_work.required_resources IS
  'Снимок требуемых ресурсов на момент выпуска плана.';
COMMENT ON COLUMN plan_work.status IS 'Состояние работы в плане.';
COMMENT ON COLUMN plan_work.deviation_reason IS
  'Причина переноса или отмены; обязательна для соответствующих состояний.';
COMMENT ON COLUMN plan_work.created_outside_template IS
  'Признак внеплановой работы, добавленной без изменения шаблона.';
COMMENT ON CONSTRAINT ck_plan_work_deviation_reason ON plan_work IS
  'Перенос или отмена работы требуют указания причины.';
COMMENT ON CONSTRAINT uq_plan_work_seq ON plan_work IS
  'Позиция работы уникальна внутри плана.';

CREATE TABLE work_execution (
  id           bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  plan_work_id bigint NOT NULL REFERENCES plan_work (id) ON DELETE CASCADE,
  executed_at  timestamptz NOT NULL,
  performed_by bigint NOT NULL REFERENCES app_user (id) ON DELETE RESTRICT,
  note         text,
  CONSTRAINT uq_work_execution_plan_work UNIQUE (plan_work_id)
);

COMMENT ON TABLE work_execution IS 'Факт выполнения работы плана ТОР.';
COMMENT ON COLUMN work_execution.id IS 'Суррогатный первичный ключ.';
COMMENT ON COLUMN work_execution.plan_work_id IS 'Выполненная работа плана.';
COMMENT ON COLUMN work_execution.executed_at IS 'Фактический момент выполнения.';
COMMENT ON COLUMN work_execution.performed_by IS 'Исполнитель, зафиксировавший выполнение.';
COMMENT ON COLUMN work_execution.note IS 'Примечание к выполнению.';
COMMENT ON CONSTRAINT uq_work_execution_plan_work ON work_execution IS
  'Работа плана выполняется однократно (повторное выполнение — новая работа).';

CREATE TABLE resource_consumption (
  id                bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  work_execution_id bigint NOT NULL REFERENCES work_execution (id) ON DELETE CASCADE,
  resource_type_id  bigint NOT NULL REFERENCES resource_type (id) ON DELETE RESTRICT,
  quantity          numeric(12, 3) NOT NULL,
  CONSTRAINT ck_resource_consumption_quantity CHECK (quantity >= 0),
  CONSTRAINT uq_resource_consumption UNIQUE (work_execution_id, resource_type_id)
);

COMMENT ON TABLE resource_consumption IS 'Фактический расход ресурсов при выполнении работы.';
COMMENT ON COLUMN resource_consumption.id IS 'Суррогатный первичный ключ.';
COMMENT ON COLUMN resource_consumption.work_execution_id IS 'Выполнение, к которому относится расход.';
COMMENT ON COLUMN resource_consumption.resource_type_id IS 'Вид израсходованного ресурса.';
COMMENT ON COLUMN resource_consumption.quantity IS 'Фактически израсходованное количество.';
COMMENT ON CONSTRAINT uq_resource_consumption ON resource_consumption IS
  'Вид ресурса учитывается в выполнении не более одного раза.';

-- Issue a plan: resolve the applicable normative works and freeze them.
--
-- Resolution rule: active templates for the instance's model, whose validity overlaps
-- the plan period, covering both model scope and component scope. Works are numbered
-- model-scope first, then in template order, so the sequence is deterministic.
CREATE OR REPLACE FUNCTION issue_plan(p_plan_id bigint) RETURNS void
LANGUAGE plpgsql
AS $$
DECLARE
  v_plan maintenance_plan%ROWTYPE;
  v_classifier bigint;
BEGIN
  SELECT * INTO v_plan FROM maintenance_plan WHERE id = p_plan_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'План % не найден', p_plan_id USING ERRCODE = 'no_data_found';
  END IF;

  IF v_plan.state <> 'draft' THEN
    RAISE EXCEPTION 'План % уже выпущен и не может быть изменён', p_plan_id
      USING ERRCODE = 'object_not_in_prerequisite_state';
  END IF;

  SELECT classifier_id INTO v_classifier
    FROM equipment_instance WHERE id = v_plan.instance_id;
  IF v_classifier IS NULL THEN
    RAISE EXCEPTION 'Экземпляр изделия % не найден', v_plan.instance_id
      USING ERRCODE = 'no_data_found';
  END IF;

  DELETE FROM plan_work WHERE plan_id = p_plan_id;

  INSERT INTO plan_work (
    plan_id, work_type_id, template_id, seq, due_date, due_interval_days, required_resources
  )
  SELECT
    p_plan_id,
    tw.work_type_id,
    mt.id,
    row_number() OVER (ORDER BY mt.component_ref NULLS FIRST, tw.seq),
    LEAST(v_plan.period_end, v_plan.period_start + COALESCE(tw.interval_days, 0)),
    tw.interval_days,
    COALESCE((
      SELECT jsonb_agg(
               jsonb_build_object(
                 'resourceTypeCode', rt.code,
                 'quantity', twr.quantity,
                 'unit', rt.unit
               ) ORDER BY rt.code
             )
      FROM template_work_resource twr
      JOIN resource_type rt ON rt.id = twr.resource_type_id
      WHERE twr.template_work_id = tw.id
    ), '[]'::jsonb)
  FROM maintenance_template mt
  JOIN template_work tw ON tw.template_id = mt.id
  WHERE mt.classifier_id = v_classifier
    AND mt.status = 'active'
    AND mt.valid_from <= v_plan.period_end
    AND (mt.valid_to IS NULL OR mt.valid_to >= v_plan.period_start);

  UPDATE maintenance_plan
     SET state = 'issued',
         issued_at = now(),
         issued_by = nullif(current_setting('app.current_user_id', true), '')::bigint,
         normative_snapshot = COALESCE((
           SELECT jsonb_agg(to_jsonb(pw) ORDER BY pw.seq) FROM plan_work pw WHERE pw.plan_id = p_plan_id
         ), '[]'::jsonb)
   WHERE id = p_plan_id;
END;
$$;

COMMENT ON FUNCTION issue_plan(bigint) IS
  'Выпускает план ТОР: подбирает применимые работы по нормативам и фиксирует их.';

-- Guard the freeze: an issued plan's work set is immutable.
CREATE OR REPLACE FUNCTION guard_issued_plan_works() RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  v_state plan_state;
BEGIN
  SELECT state INTO v_state
    FROM maintenance_plan
   WHERE id = COALESCE(NEW.plan_id, OLD.plan_id);

  IF v_state IS NOT NULL AND v_state <> 'draft' THEN
    RAISE EXCEPTION 'Состав выпущенного или закрытого плана изменять нельзя'
      USING ERRCODE = 'object_not_in_prerequisite_state';
  END IF;

  RETURN COALESCE(NEW, OLD);
END;
$$;

COMMENT ON FUNCTION guard_issued_plan_works() IS
  'Запрещает добавлять и удалять работы выпущенного плана.';

CREATE TRIGGER trg_plan_work_freeze
  BEFORE INSERT OR DELETE ON plan_work
  FOR EACH ROW EXECUTE FUNCTION guard_issued_plan_works();

-- Down Migration

DROP TRIGGER IF EXISTS trg_plan_work_freeze ON plan_work;
DROP FUNCTION IF EXISTS guard_issued_plan_works();
DROP FUNCTION IF EXISTS issue_plan(bigint);
DROP TABLE IF EXISTS resource_consumption;
DROP TABLE IF EXISTS work_execution;
DROP TABLE IF EXISTS plan_work;
DROP TABLE IF EXISTS maintenance_plan;
DROP TYPE IF EXISTS plan_work_status;
DROP TYPE IF EXISTS plan_state;

-- Migration: monitored parameters, their value constraints, readings and faults.
--
-- The assignment requires the storage model itself to support constraints on parameter
-- values (DR-006), so the evaluation lives in the database rather than only in the
-- application: a value that violates an enumeration is refused even when written by a
-- script, and a value outside a range is stored but flagged (FR-013).
--
-- Rollback path: dropping these tables discards parameter definitions and control
-- history.

-- Up Migration

CREATE TYPE parameter_value_type AS ENUM ('numeric', 'enum', 'boolean');
COMMENT ON TYPE parameter_value_type IS 'Тип значения контролируемого параметра.';

CREATE TYPE reading_source AS ENUM ('manual', 'sensor', 'imported');
COMMENT ON TYPE reading_source IS
  'Источник измерения: ручной ввод, датчик, импорт.';

CREATE TYPE constraint_kind AS ENUM ('range', 'enum_set', 'tolerance');
COMMENT ON TYPE constraint_kind IS
  'Вид ограничения на значение параметра: диапазон, перечень, допуск.';

CREATE TABLE parameter_def (
  id            bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  classifier_id bigint NOT NULL REFERENCES tor_classifier (id) ON DELETE RESTRICT,
  code          text NOT NULL,
  name          text NOT NULL,
  unit          text,
  value_type    parameter_value_type NOT NULL,
  is_required   boolean NOT NULL DEFAULT false,
  CONSTRAINT uq_parameter_def_code UNIQUE (classifier_id, code),
  CONSTRAINT ck_parameter_def_code_not_blank CHECK (length(btrim(code)) > 0),
  CONSTRAINT ck_parameter_def_name_not_blank CHECK (length(btrim(name)) > 0),
  CONSTRAINT ck_parameter_def_unit_required CHECK (value_type <> 'numeric' OR unit IS NOT NULL)
);

COMMENT ON TABLE parameter_def IS
  'Контролируемый параметр подкласса объектов ТОР.';
COMMENT ON COLUMN parameter_def.id IS 'Суррогатный первичный ключ.';
COMMENT ON COLUMN parameter_def.classifier_id IS 'Подкласс ТОР, к которому относится параметр.';
COMMENT ON COLUMN parameter_def.code IS 'Код параметра, уникальный в пределах подкласса.';
COMMENT ON COLUMN parameter_def.name IS 'Наименование параметра.';
COMMENT ON COLUMN parameter_def.unit IS 'Единица измерения; обязательна для числового параметра.';
COMMENT ON COLUMN parameter_def.value_type IS 'Тип значения параметра.';
COMMENT ON COLUMN parameter_def.is_required IS 'Признак обязательности контроля параметра.';
COMMENT ON CONSTRAINT uq_parameter_def_code ON parameter_def IS
  'Код параметра уникален в пределах подкласса.';
COMMENT ON CONSTRAINT ck_parameter_def_unit_required ON parameter_def IS
  'Числовой параметр обязан иметь единицу измерения.';

CREATE TABLE parameter_constraint (
  id               bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  parameter_def_id bigint NOT NULL REFERENCES parameter_def (id) ON DELETE CASCADE,
  kind             constraint_kind NOT NULL,
  min_value        numeric(18, 6),
  max_value        numeric(18, 6),
  enum_values      text[],
  tolerance        numeric(18, 6),
  effective_from   date NOT NULL DEFAULT current_date,
  CONSTRAINT ck_parameter_constraint_shape CHECK (
    (kind = 'range' AND min_value IS NOT NULL AND max_value IS NOT NULL AND max_value >= min_value)
    OR (kind = 'enum_set' AND enum_values IS NOT NULL AND cardinality(enum_values) > 0)
    OR (kind = 'tolerance' AND tolerance IS NOT NULL AND tolerance > 0)
  )
);

COMMENT ON TABLE parameter_constraint IS
  'Ограничение на значение параметра (диапазон, перечень или допуск).';
COMMENT ON COLUMN parameter_constraint.id IS 'Суррогатный первичный ключ.';
COMMENT ON COLUMN parameter_constraint.parameter_def_id IS 'Параметр, к которому относится ограничение.';
COMMENT ON COLUMN parameter_constraint.kind IS 'Вид ограничения.';
COMMENT ON COLUMN parameter_constraint.min_value IS 'Нижняя граница диапазона.';
COMMENT ON COLUMN parameter_constraint.max_value IS 'Верхняя граница диапазона.';
COMMENT ON COLUMN parameter_constraint.enum_values IS 'Перечень допустимых значений.';
COMMENT ON COLUMN parameter_constraint.tolerance IS 'Величина допуска.';
COMMENT ON COLUMN parameter_constraint.effective_from IS 'Дата начала действия ограничения.';
COMMENT ON CONSTRAINT ck_parameter_constraint_shape ON parameter_constraint IS
  'Набор полей ограничения должен соответствовать его виду.';

CREATE TABLE parameter_reading (
  id               bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  instance_id      bigint NOT NULL REFERENCES equipment_instance (id) ON DELETE RESTRICT,
  parameter_def_id bigint NOT NULL REFERENCES parameter_def (id) ON DELETE RESTRICT,
  value_num        numeric(18, 6),
  value_text       text,
  value_bool       boolean,
  measured_at      timestamptz NOT NULL,
  source           reading_source NOT NULL DEFAULT 'manual',
  in_tolerance     boolean NOT NULL DEFAULT true,
  violation_reason text,
  CONSTRAINT ck_parameter_reading_single_value CHECK (
    (value_num IS NOT NULL)::int + (value_text IS NOT NULL)::int + (value_bool IS NOT NULL)::int = 1
  )
);

COMMENT ON TABLE parameter_reading IS
  'Результат контроля параметра: измеренное значение с временем и источником.';
COMMENT ON COLUMN parameter_reading.id IS 'Суррогатный первичный ключ.';
COMMENT ON COLUMN parameter_reading.instance_id IS 'Экземпляр изделия, у которого измерен параметр.';
COMMENT ON COLUMN parameter_reading.parameter_def_id IS 'Измеряемый параметр.';
COMMENT ON COLUMN parameter_reading.value_num IS 'Измеренное числовое значение.';
COMMENT ON COLUMN parameter_reading.value_text IS 'Измеренное перечислимое значение.';
COMMENT ON COLUMN parameter_reading.value_bool IS 'Измеренное логическое значение.';
COMMENT ON COLUMN parameter_reading.measured_at IS 'Момент измерения.';
COMMENT ON COLUMN parameter_reading.source IS 'Источник измерения.';
COMMENT ON COLUMN parameter_reading.in_tolerance IS
  'Признак соответствия объявленному ограничению; вычисляется триггером.';
COMMENT ON COLUMN parameter_reading.violation_reason IS
  'Причина признания значения недопустимым; заполняется триггером.';
COMMENT ON CONSTRAINT ck_parameter_reading_single_value ON parameter_reading IS
  'Заполняется ровно одно из трёх значений — числовое, текстовое или логическое.';

CREATE TABLE fault_type (
  id        bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  code      text NOT NULL,
  name      text NOT NULL,
  is_active boolean NOT NULL DEFAULT true,
  CONSTRAINT uq_fault_type_code UNIQUE (code),
  CONSTRAINT ck_fault_type_code_not_blank CHECK (length(btrim(code)) > 0),
  CONSTRAINT ck_fault_type_name_not_blank CHECK (length(btrim(name)) > 0)
);

COMMENT ON TABLE fault_type IS 'Классификатор неисправностей.';
COMMENT ON COLUMN fault_type.id IS 'Суррогатный первичный ключ.';
COMMENT ON COLUMN fault_type.code IS 'Уникальный код неисправности.';
COMMENT ON COLUMN fault_type.name IS 'Наименование неисправности.';
COMMENT ON COLUMN fault_type.is_active IS 'Признак действующей записи классификатора.';

CREATE TABLE fault_record (
  id            bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  instance_id   bigint NOT NULL REFERENCES equipment_instance (id) ON DELETE RESTRICT,
  fault_type_id bigint NOT NULL REFERENCES fault_type (id) ON DELETE RESTRICT,
  work_type_id  bigint REFERENCES work_type (id) ON DELETE RESTRICT,
  detected_at   timestamptz NOT NULL,
  note          text
);

COMMENT ON TABLE fault_record IS 'Зафиксированная неисправность экземпляра изделия.';
COMMENT ON COLUMN fault_record.id IS 'Суррогатный первичный ключ.';
COMMENT ON COLUMN fault_record.instance_id IS 'Экземпляр, у которого выявлена неисправность.';
COMMENT ON COLUMN fault_record.fault_type_id IS 'Вид неисправности по классификатору.';
COMMENT ON COLUMN fault_record.work_type_id IS 'Работа, которой устранена неисправность.';
COMMENT ON COLUMN fault_record.detected_at IS 'Момент выявления неисправности.';
COMMENT ON COLUMN fault_record.note IS 'Примечание.';

-- Evaluate a reading against the active constraints of its parameter.
--
-- Range and tolerance violations are recorded (the value is still useful history);
-- enumeration violations are refused outright, because an unknown state is not data.
CREATE OR REPLACE FUNCTION evaluate_parameter_reading() RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  v_type parameter_value_type;
  v_constraint record;
BEGIN
  SELECT value_type INTO v_type FROM parameter_def WHERE id = NEW.parameter_def_id;

  NEW.in_tolerance := true;
  NEW.violation_reason := NULL;

  FOR v_constraint IN
    SELECT * FROM parameter_constraint
     WHERE parameter_def_id = NEW.parameter_def_id
       AND effective_from <= NEW.measured_at::date
  LOOP
    IF v_constraint.kind = 'enum_set' THEN
      IF NEW.value_text IS NULL OR NOT (NEW.value_text = ANY (v_constraint.enum_values)) THEN
        RAISE EXCEPTION
          'Значение % не входит в перечень допустимых (%)',
          coalesce(NEW.value_text, 'NULL'), array_to_string(v_constraint.enum_values, ', ')
          USING ERRCODE = 'check_violation';
      END IF;

    ELSIF v_constraint.kind = 'range' AND NEW.value_num IS NOT NULL THEN
      IF NEW.value_num < v_constraint.min_value OR NEW.value_num > v_constraint.max_value THEN
        NEW.in_tolerance := false;
        NEW.violation_reason :=
          format('Значение %s вне диапазона %s..%s',
                 NEW.value_num, v_constraint.min_value, v_constraint.max_value);
      END IF;

    ELSIF v_constraint.kind = 'tolerance' AND NEW.value_num IS NOT NULL THEN
      IF abs(NEW.value_num) > v_constraint.tolerance THEN
        NEW.in_tolerance := false;
        NEW.violation_reason :=
          format('Отклонение %s превышает допуск %s', NEW.value_num, v_constraint.tolerance);
      END IF;
    END IF;
  END LOOP;

  RETURN NEW;
END;
$$;

COMMENT ON FUNCTION evaluate_parameter_reading() IS
  'Проверяет значение параметра по действующим ограничениям и фиксирует нарушение.';

CREATE TRIGGER trg_parameter_reading_evaluate
  BEFORE INSERT OR UPDATE ON parameter_reading
  FOR EACH ROW EXECUTE FUNCTION evaluate_parameter_reading();

-- Down Migration

DROP TRIGGER IF EXISTS trg_parameter_reading_evaluate ON parameter_reading;
DROP FUNCTION IF EXISTS evaluate_parameter_reading();
DROP TABLE IF EXISTS fault_record;
DROP TABLE IF EXISTS fault_type;
DROP TABLE IF EXISTS parameter_reading;
DROP TABLE IF EXISTS parameter_constraint;
DROP TABLE IF EXISTS parameter_def;
DROP TYPE IF EXISTS constraint_kind;
DROP TYPE IF EXISTS reading_source;
DROP TYPE IF EXISTS parameter_value_type;

-- Migration: equipment instances (экземпляры изделий).
--
-- Completes the object model required by FR-002 and FR-003: a physical unit is either
-- uniquely identified (serial or local number) or an indistinguishable member of a
-- batch. Plans, readings and faults all hang off this table, so it must exist before
-- the planning tables.
--
-- Rollback path: dropping this table discards instance identity and everything that
-- will later reference it. Export dependent data first.

-- Up Migration

CREATE TYPE identification_type AS ENUM ('identified', 'batch_member', 'batch_lot');
COMMENT ON TYPE identification_type IS
  'Способ идентификации экземпляра: уникальный номер или неразличимая партия.';

CREATE TYPE instance_status AS ENUM ('active', 'retired');
COMMENT ON TYPE instance_status IS 'Состояние экземпляра изделия.';

CREATE TABLE equipment_instance (
  id                  bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  classifier_id       bigint NOT NULL REFERENCES tor_classifier (id) ON DELETE RESTRICT,
  identification_type identification_type NOT NULL,
  serial_number       text,
  batch_ref           text,
  status              instance_status NOT NULL DEFAULT 'active',
  commissioned_at     date,
  retired_at          date,
  CONSTRAINT ck_equipment_instance_identified_has_serial CHECK (
    identification_type <> 'identified' OR serial_number IS NOT NULL
  ),
  CONSTRAINT ck_equipment_instance_batch_has_ref CHECK (
    identification_type = 'identified' OR batch_ref IS NOT NULL
  ),
  CONSTRAINT ck_equipment_instance_retired_at CHECK (
    (status = 'active' AND retired_at IS NULL) OR (status = 'retired' AND retired_at IS NOT NULL)
  )
);

COMMENT ON TABLE equipment_instance IS
  'Экземпляр изделия — физически существующая единица, для которой ведутся работы ТОР.';
COMMENT ON COLUMN equipment_instance.id IS 'Суррогатный первичный ключ.';
COMMENT ON COLUMN equipment_instance.classifier_id IS
  'Модель или артикул изделия, к которому относится экземпляр.';
COMMENT ON COLUMN equipment_instance.identification_type IS
  'Способ идентификации экземпляра.';
COMMENT ON COLUMN equipment_instance.serial_number IS
  'Заводской или локальный номер; обязателен для идентифицированных экземпляров.';
COMMENT ON COLUMN equipment_instance.batch_ref IS
  'Обозначение партии; обязательно для неидентифицированных экземпляров.';
COMMENT ON COLUMN equipment_instance.status IS 'Состояние экземпляра.';
COMMENT ON COLUMN equipment_instance.commissioned_at IS 'Дата ввода в эксплуатацию.';
COMMENT ON COLUMN equipment_instance.retired_at IS 'Дата вывода из эксплуатации.';
COMMENT ON CONSTRAINT ck_equipment_instance_identified_has_serial ON equipment_instance IS
  'Идентифицированный экземпляр обязан иметь уникальный номер.';
COMMENT ON CONSTRAINT ck_equipment_instance_batch_has_ref ON equipment_instance IS
  'Неидентифицированный экземпляр обязан ссылаться на партию.';
COMMENT ON CONSTRAINT ck_equipment_instance_retired_at ON equipment_instance IS
  'Дата вывода заполняется тогда и только тогда, когда экземпляр выведен из эксплуатации.';

-- A serial number is unique inside its model, not globally: two vendors may use the
-- same numbering scheme.
CREATE UNIQUE INDEX uq_equipment_instance_serial_per_model
  ON equipment_instance (classifier_id, serial_number)
  WHERE serial_number IS NOT NULL;
COMMENT ON INDEX uq_equipment_instance_serial_per_model IS
  'Уникальность заводского номера в пределах модели изделия.';

-- An instance must point at a model or article node, never at a class or group.
CREATE OR REPLACE FUNCTION assert_instance_classifier_is_model() RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  v_kind classifier_kind;
BEGIN
  SELECT kind INTO v_kind FROM tor_classifier WHERE id = NEW.classifier_id;

  IF v_kind IS NULL THEN
    RAISE EXCEPTION 'Узел классификатора % не найден', NEW.classifier_id
      USING ERRCODE = 'foreign_key_violation';
  END IF;

  IF v_kind NOT IN ('model', 'article') THEN
    RAISE EXCEPTION
      'Экземпляр может ссылаться только на модель или артикул (получено: %)', v_kind
      USING ERRCODE = 'check_violation';
  END IF;

  RETURN NEW;
END;
$$;

COMMENT ON FUNCTION assert_instance_classifier_is_model() IS
  'Проверяет, что экземпляр изделия ссылается на модель или артикул.';

CREATE TRIGGER trg_equipment_instance_kind
  BEFORE INSERT OR UPDATE OF classifier_id ON equipment_instance
  FOR EACH ROW EXECUTE FUNCTION assert_instance_classifier_is_model();

-- Down Migration

DROP TRIGGER IF EXISTS trg_equipment_instance_kind ON equipment_instance;
DROP FUNCTION IF EXISTS assert_instance_classifier_is_model();
DROP INDEX IF EXISTS uq_equipment_instance_serial_per_model;
DROP TABLE IF EXISTS equipment_instance;
DROP TYPE IF EXISTS instance_status;
DROP TYPE IF EXISTS identification_type;

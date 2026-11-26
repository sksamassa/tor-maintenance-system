-- Migration: maintenance templates (route technology), their resources, and rules.
--
-- A template is an ordered sequence of classified works with declared resource
-- requirements, attached either to an equipment model or to one of its components
-- (FR-006, FR-007). `seq` carries the order explicitly — never insertion order.
--
-- All five tables are normative data, so every one carries the audit trigger.
--
-- Rollback path: dropping these tables removes the normative base for planning.
-- Export audit_log first in any environment that matters.

-- Up Migration

CREATE TYPE template_target_kind AS ENUM ('model', 'component');
COMMENT ON TYPE template_target_kind IS
  'Область действия шаблона ТОР: модель изделия или её составная часть.';

CREATE TYPE template_status AS ENUM ('draft', 'active', 'retired');
COMMENT ON TYPE template_status IS
  'Состояние шаблона ТОР; в планировании участвуют только активные шаблоны.';

CREATE TYPE rule_scope_kind AS ENUM ('template', 'model');
COMMENT ON TYPE rule_scope_kind IS 'Область действия правила ТОР.';

CREATE TYPE rule_kind AS ENUM ('periodicity', 'condition', 'parameter_trigger');
COMMENT ON TYPE rule_kind IS
  'Вид правила ТОР: периодичность, условие состояния, срабатывание по параметру.';

CREATE TABLE maintenance_template (
  id            bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  target_kind   template_target_kind NOT NULL,
  classifier_id bigint NOT NULL REFERENCES tor_classifier (id) ON DELETE RESTRICT,
  component_ref text,
  name          text NOT NULL,
  version       integer NOT NULL DEFAULT 1,
  status        template_status NOT NULL DEFAULT 'draft',
  valid_from    date NOT NULL,
  valid_to      date,
  CONSTRAINT ck_maintenance_template_component_ref CHECK (
    target_kind = 'model' OR component_ref IS NOT NULL
  ),
  CONSTRAINT ck_maintenance_template_version_positive CHECK (version > 0),
  CONSTRAINT ck_maintenance_template_validity_order CHECK (valid_to IS NULL OR valid_to >= valid_from),
  CONSTRAINT ck_maintenance_template_name_not_blank CHECK (length(btrim(name)) > 0),
  CONSTRAINT uq_maintenance_template_scope UNIQUE (classifier_id, component_ref, version)
);

COMMENT ON TABLE maintenance_template IS
  'Шаблон ТОР (маршрутная технология): упорядоченная последовательность работ с ресурсами.';
COMMENT ON COLUMN maintenance_template.id IS 'Суррогатный первичный ключ.';
COMMENT ON COLUMN maintenance_template.target_kind IS
  'Область действия: модель изделия или составная часть.';
COMMENT ON COLUMN maintenance_template.classifier_id IS 'Модель изделия, к которой относится шаблон.';
COMMENT ON COLUMN maintenance_template.component_ref IS
  'Ссылка на составную часть; обязательна при target_kind = component.';
COMMENT ON COLUMN maintenance_template.name IS 'Наименование шаблона (например, «ТО-1 компрессора»).';
COMMENT ON COLUMN maintenance_template.version IS 'Версия шаблона; вместе с областью уникальна.';
COMMENT ON COLUMN maintenance_template.status IS 'Состояние шаблона.';
COMMENT ON COLUMN maintenance_template.valid_from IS 'Начало срока действия нормативных данных.';
COMMENT ON COLUMN maintenance_template.valid_to IS 'Окончание срока действия; NULL — бессрочно.';
COMMENT ON CONSTRAINT ck_maintenance_template_component_ref ON maintenance_template IS
  'Шаблон составной части обязан указывать составную часть.';
COMMENT ON CONSTRAINT uq_maintenance_template_scope ON maintenance_template IS
  'Версия шаблона уникальна в пределах модели и составной части.';

CREATE TRIGGER trg_maintenance_template_audit
  AFTER INSERT OR UPDATE OR DELETE ON maintenance_template
  FOR EACH ROW EXECUTE FUNCTION audit_normative_change();

CREATE TABLE template_work (
  id             bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  template_id    bigint NOT NULL REFERENCES maintenance_template (id) ON DELETE CASCADE,
  work_type_id   bigint NOT NULL REFERENCES work_type (id) ON DELETE RESTRICT,
  seq            integer NOT NULL,
  interval_days  integer,
  duration_hours numeric(6, 2),
  note           text,
  CONSTRAINT ck_template_work_seq_positive CHECK (seq > 0),
  CONSTRAINT ck_template_work_interval_positive CHECK (interval_days IS NULL OR interval_days > 0),
  CONSTRAINT ck_template_work_duration_positive CHECK (duration_hours IS NULL OR duration_hours > 0),
  CONSTRAINT uq_template_work_seq UNIQUE (template_id, seq)
);

COMMENT ON TABLE template_work IS
  'Работа в составе шаблона ТОР с явной позицией в последовательности.';
COMMENT ON COLUMN template_work.id IS 'Суррогатный первичный ключ.';
COMMENT ON COLUMN template_work.template_id IS 'Шаблон, которому принадлежит работа.';
COMMENT ON COLUMN template_work.work_type_id IS 'Вид работ по классификатору работ ТОР.';
COMMENT ON COLUMN template_work.seq IS
  'Позиция работы в шаблоне (1..n); определяет порядок выполнения.';
COMMENT ON COLUMN template_work.interval_days IS 'Периодичность выполнения работы в днях.';
COMMENT ON COLUMN template_work.duration_hours IS 'Нормативная трудоёмкость в часах.';
COMMENT ON COLUMN template_work.note IS 'Произвольное примечание к работе.';
COMMENT ON CONSTRAINT uq_template_work_seq ON template_work IS
  'Позиция работы уникальна внутри шаблона.';

CREATE TRIGGER trg_template_work_audit
  AFTER INSERT OR UPDATE OR DELETE ON template_work
  FOR EACH ROW EXECUTE FUNCTION audit_normative_change();

CREATE TABLE resource_type (
  id   bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  code text NOT NULL,
  name text NOT NULL,
  unit text NOT NULL,
  CONSTRAINT uq_resource_type_code UNIQUE (code),
  CONSTRAINT ck_resource_type_code_not_blank CHECK (length(btrim(code)) > 0),
  CONSTRAINT ck_resource_type_name_not_blank CHECK (length(btrim(name)) > 0),
  CONSTRAINT ck_resource_type_unit_not_blank CHECK (length(btrim(unit)) > 0)
);

COMMENT ON TABLE resource_type IS 'Вид ресурса (средства ТОР), требуемого для выполнения работы.';
COMMENT ON COLUMN resource_type.id IS 'Суррогатный первичный ключ.';
COMMENT ON COLUMN resource_type.code IS 'Уникальный код ресурса.';
COMMENT ON COLUMN resource_type.name IS 'Наименование ресурса.';
COMMENT ON COLUMN resource_type.unit IS 'Единица измерения (шт, л, кг, ч).';

CREATE TABLE template_work_resource (
  id               bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  template_work_id bigint NOT NULL REFERENCES template_work (id) ON DELETE CASCADE,
  resource_type_id bigint NOT NULL REFERENCES resource_type (id) ON DELETE RESTRICT,
  quantity         numeric(12, 3) NOT NULL,
  CONSTRAINT ck_template_work_resource_quantity_positive CHECK (quantity > 0),
  CONSTRAINT uq_template_work_resource UNIQUE (template_work_id, resource_type_id)
);

COMMENT ON TABLE template_work_resource IS 'Требуемый ресурс работы шаблона с количеством.';
COMMENT ON COLUMN template_work_resource.id IS 'Суррогатный первичный ключ.';
COMMENT ON COLUMN template_work_resource.template_work_id IS 'Работа шаблона, для которой указан ресурс.';
COMMENT ON COLUMN template_work_resource.resource_type_id IS 'Вид требуемого ресурса.';
COMMENT ON COLUMN template_work_resource.quantity IS 'Количество ресурса, больше нуля.';
COMMENT ON CONSTRAINT uq_template_work_resource ON template_work_resource IS
  'Вид ресурса указывается для работы не более одного раза.';

CREATE TRIGGER trg_template_work_resource_audit
  AFTER INSERT OR UPDATE OR DELETE ON template_work_resource
  FOR EACH ROW EXECUTE FUNCTION audit_normative_change();

CREATE TABLE normative_rule (
  id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  scope_kind  rule_scope_kind NOT NULL,
  scope_id    bigint NOT NULL,
  rule_kind   rule_kind NOT NULL,
  expression  text NOT NULL,
  period_days integer,
  valid_from  date NOT NULL,
  valid_to    date,
  version     integer NOT NULL DEFAULT 1,
  CONSTRAINT ck_normative_rule_periodicity CHECK (
    rule_kind <> 'periodicity' OR (period_days IS NOT NULL AND period_days > 0)
  ),
  CONSTRAINT ck_normative_rule_expression_not_blank CHECK (length(btrim(expression)) > 0),
  CONSTRAINT ck_normative_rule_validity_order CHECK (valid_to IS NULL OR valid_to >= valid_from)
);

COMMENT ON TABLE normative_rule IS
  'Правило ТОР: условие применимости работы (периодичность, состояние, параметр).';
COMMENT ON COLUMN normative_rule.id IS 'Суррогатный первичный ключ.';
COMMENT ON COLUMN normative_rule.scope_kind IS 'Область действия правила (шаблон или модель).';
COMMENT ON COLUMN normative_rule.scope_id IS 'Идентификатор объекта области действия.';
COMMENT ON COLUMN normative_rule.rule_kind IS 'Вид правила.';
COMMENT ON COLUMN normative_rule.expression IS
  'Выражение правила на предметно-ориентированном языке; разбирается вычислителем правил.';
COMMENT ON COLUMN normative_rule.period_days IS
  'Периодичность в днях; обязательна для правила периодичности.';
COMMENT ON COLUMN normative_rule.valid_from IS 'Начало срока действия правила.';
COMMENT ON COLUMN normative_rule.valid_to IS 'Окончание срока действия; NULL — бессрочно.';
COMMENT ON COLUMN normative_rule.version IS 'Версия правила.';
COMMENT ON CONSTRAINT ck_normative_rule_periodicity ON normative_rule IS
  'Правило периодичности обязано задавать положительный период в днях.';

CREATE TRIGGER trg_normative_rule_audit
  AFTER INSERT OR UPDATE OR DELETE ON normative_rule
  FOR EACH ROW EXECUTE FUNCTION audit_normative_change();

-- Down Migration

DROP TRIGGER IF EXISTS trg_normative_rule_audit ON normative_rule;
DROP TABLE IF EXISTS normative_rule;
DROP TRIGGER IF EXISTS trg_template_work_resource_audit ON template_work_resource;
DROP TABLE IF EXISTS template_work_resource;
DROP TABLE IF EXISTS resource_type;
DROP TRIGGER IF EXISTS trg_template_work_audit ON template_work;
DROP TABLE IF EXISTS template_work;
DROP TRIGGER IF EXISTS trg_maintenance_template_audit ON maintenance_template;
DROP TABLE IF EXISTS maintenance_template;
DROP TYPE IF EXISTS rule_kind;
DROP TYPE IF EXISTS rule_scope_kind;
DROP TYPE IF EXISTS template_status;
DROP TYPE IF EXISTS template_target_kind;

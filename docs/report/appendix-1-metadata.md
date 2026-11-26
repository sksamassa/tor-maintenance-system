# Приложение 1. Скрипты метаданных

Скрипты приведены в порядке применения. Каждая миграция содержит разделы
`-- Up Migration` и `-- Down Migration`: путь отката указан для каждой таблицы,
типа и функции. Все таблицы, столбцы и ограничения снабжены `COMMENT ON`
(требование DR-007).

Состав: 13 миграций, 1407 строк, 176 строк комментариев.

Файл сформирован командой `node scripts/build-metadata-appendix.mjs` из
`db/migrations/*.sql`; редактировать его вручную не следует.

### 1795712973813_extensions.sql

_ltree  — materialised paths for the single open classifier of ТОР objects_

```sql
-- Migration 0001: required PostgreSQL extensions.
--
-- ltree  — materialised paths for the single open classifier of ТОР objects
--          (ancestor/descendant queries via the <@ operator, GIST-indexed).
-- citext — case-insensitive e-mail addresses for application users.
--
-- Rollback path (Down Migration): drop both extensions. This is only safe when no
-- object of those types remains; dropping is therefore last-resort, and the
-- supported rollback of a deployed environment is to restore from backup.

-- Up Migration

CREATE EXTENSION IF NOT EXISTS ltree;
CREATE EXTENSION IF NOT EXISTS citext;

COMMENT ON EXTENSION ltree IS
  'Иерархические пути классификатора объектов ТОР (ГОСТ 18322).';
COMMENT ON EXTENSION citext IS
  'Регистронезависимые адреса электронной почты пользователей.';

-- Down Migration

DROP EXTENSION IF EXISTS citext;
DROP EXTENSION IF EXISTS ltree;
```

### 1795712974813_users_audit.sql

_The audit trail is a hard requirement (FR-026, constitution Principle I): a_

```sql
-- Migration 0002: application users and the normative-change audit trail.
--
-- The audit trail is a hard requirement (FR-026, constitution Principle I): a
-- mutation of normative data must record actor, time and before/after values in the
-- same transaction as the mutation itself. The trigger function below is attached to
-- the normative tables by the migrations that create them (0004, 0006, 0007).
--
-- Rollback path: dropping these objects discards the audit history. Export
-- audit_log before rolling back in any environment that matters.

-- Up Migration

CREATE TYPE audit_action AS ENUM ('insert', 'update', 'deactivate');
COMMENT ON TYPE audit_action IS
  'Вид изменения нормативных данных: создание, изменение, деактивация.';

CREATE TABLE app_user (
  id            bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  email         citext      NOT NULL,
  password_hash text        NOT NULL,
  display_name  text        NOT NULL,
  is_active     boolean     NOT NULL DEFAULT true,
  created_at    timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT uq_app_user_email UNIQUE (email),
  CONSTRAINT ck_app_user_email_not_blank CHECK (length(btrim(email)) > 0),
  CONSTRAINT ck_app_user_display_name_not_blank CHECK (length(btrim(display_name)) > 0)
);

COMMENT ON TABLE app_user IS
  'Пользователь приложения (исполнитель ТОР, методист, планировщик, администратор).';
COMMENT ON COLUMN app_user.id IS 'Суррогатный первичный ключ.';
COMMENT ON COLUMN app_user.email IS
  'Адрес электронной почты, регистронезависимый (citext). Используется как логин.';
COMMENT ON COLUMN app_user.password_hash IS
  'Хеш пароля Argon2id. Открытый пароль никогда не хранится.';
COMMENT ON COLUMN app_user.display_name IS 'Отображаемое имя пользователя.';
COMMENT ON COLUMN app_user.is_active IS
  'Признак действующей учётной записи; деактивированные не могут войти.';
COMMENT ON COLUMN app_user.created_at IS 'Момент создания учётной записи.';
COMMENT ON CONSTRAINT uq_app_user_email ON app_user IS
  'Адрес электронной почты уникален среди всех пользователей.';
COMMENT ON CONSTRAINT ck_app_user_email_not_blank ON app_user IS
  'Адрес не может быть пустым или состоять из пробелов.';
COMMENT ON CONSTRAINT ck_app_user_display_name_not_blank ON app_user IS
  'Отображаемое имя не может быть пустым или состоять из пробелов.';

CREATE TABLE audit_log (
  id         bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  entity     text        NOT NULL,
  entity_id  bigint      NOT NULL,
  action     audit_action NOT NULL,
  actor_id   bigint      NOT NULL REFERENCES app_user (id) ON DELETE RESTRICT,
  changed_at timestamptz NOT NULL DEFAULT now(),
  before     jsonb,
  after      jsonb,
  CONSTRAINT ck_audit_log_before_or_after CHECK (before IS NOT NULL OR after IS NOT NULL)
);

COMMENT ON TABLE audit_log IS
  'Журнал изменений нормативных данных ТОР: кто, когда и что изменил.';
COMMENT ON COLUMN audit_log.entity IS 'Имя изменённой таблицы.';
COMMENT ON COLUMN audit_log.entity_id IS 'Идентификатор изменённой записи.';
COMMENT ON COLUMN audit_log.action IS 'Вид изменения.';
COMMENT ON COLUMN audit_log.actor_id IS 'Пользователь, выполнивший изменение.';
COMMENT ON COLUMN audit_log.changed_at IS 'Момент изменения.';
COMMENT ON COLUMN audit_log.before IS 'Состояние записи до изменения (NULL при создании).';
COMMENT ON COLUMN audit_log.after IS 'Состояние записи после изменения (NULL при удалении).';
COMMENT ON CONSTRAINT ck_audit_log_before_or_after ON audit_log IS
  'Запись журнала должна содержать хотя бы одно состояние — до или после.';

-- Generic audit trigger for normative tables.
--
-- The acting user is taken from the session variable app.current_user_id, which the
-- application sets inside the transaction (`SET LOCAL app.current_user_id = ...`).
-- When it is absent the change is attributed to no user, which the NOT NULL on
-- actor_id turns into an error — a silent unattributed normative edit is worse than
-- a failed one.
CREATE OR REPLACE FUNCTION audit_normative_change() RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  v_actor bigint;
  v_action audit_action;
BEGIN
  v_actor := nullif(current_setting('app.current_user_id', true), '')::bigint;

  IF v_actor IS NULL THEN
    RAISE EXCEPTION
      'audit: app.current_user_id is not set; normative changes must be attributed'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  IF TG_OP = 'INSERT' THEN
    v_action := 'insert';
    INSERT INTO audit_log (entity, entity_id, action, actor_id, before, after)
    VALUES (TG_TABLE_NAME, (to_jsonb(NEW) ->> 'id')::bigint, v_action, v_actor, NULL, to_jsonb(NEW));
    RETURN NEW;
  ELSIF TG_OP = 'DELETE' THEN
    v_action := 'deactivate';
    INSERT INTO audit_log (entity, entity_id, action, actor_id, before, after)
    VALUES (TG_TABLE_NAME, (to_jsonb(OLD) ->> 'id')::bigint, v_action, v_actor, to_jsonb(OLD), NULL);
    RETURN OLD;
  ELSE
    v_action := 'update';
    INSERT INTO audit_log (entity, entity_id, action, actor_id, before, after)
    VALUES (TG_TABLE_NAME, (to_jsonb(NEW) ->> 'id')::bigint, v_action, v_actor, to_jsonb(OLD), to_jsonb(NEW));
    RETURN NEW;
  END IF;
END;
$$;

COMMENT ON FUNCTION audit_normative_change() IS
  'Триггерная функция журналирования изменений нормативных данных ТОР '
  '(пользователь берётся из app.current_user_id текущей транзакции).';

-- Down Migration

DROP FUNCTION IF EXISTS audit_normative_change();
DROP TABLE IF EXISTS audit_log;
DROP TABLE IF EXISTS app_user;
DROP TYPE IF EXISTS audit_action;
```

### 1795712980000_classifier_work_type.sql

_The classifier is ONE hierarchy for all ТОР objects (class → group → model → article),_

```sql
-- Migration: the single open classifier of ТОР objects, and the open classifier of works.
--
-- The classifier is ONE hierarchy for all ТОР objects (class → group → model → article),
-- per the course guidance, rather than separate tables per kind. Hierarchy queries use a
-- materialised `ltree` path so "everything under this class" is indexed rather than
-- recursive.
--
-- `path` is derived from numeric ids, not from `code`: ltree labels may only contain
-- [A-Za-z0-9_], and codes are human-entered and may be Cyrillic.
--
-- Audit triggers are attached here because both tables are normative data (FR-026); the
-- trigger refuses a write that is not attributed to a user via app.current_user_id.
--
-- Rollback path: dropping these tables discards the classification and the audit trail
-- for them. Export audit_log first in any environment that matters.

-- Up Migration

CREATE TYPE classifier_kind AS ENUM ('class', 'group', 'model', 'article');
COMMENT ON TYPE classifier_kind IS
  'Уровень классификатора объектов ТОР: класс, группа, модель изделия, артикул.';

CREATE TABLE tor_classifier (
  id        bigint GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  parent_id bigint REFERENCES tor_classifier (id) ON DELETE RESTRICT,
  code      text NOT NULL,
  name      text NOT NULL,
  kind      classifier_kind NOT NULL,
  path      ltree NOT NULL,
  is_active boolean NOT NULL DEFAULT true,
  CONSTRAINT uq_tor_classifier_parent_code UNIQUE (parent_id, code),
  CONSTRAINT ck_tor_classifier_code_not_blank CHECK (length(btrim(code)) > 0),
  CONSTRAINT ck_tor_classifier_name_not_blank CHECK (length(btrim(name)) > 0),
  CONSTRAINT ck_tor_classifier_not_own_parent CHECK (parent_id IS DISTINCT FROM id)
);

COMMENT ON TABLE tor_classifier IS
  'Единый открытый классификатор всех объектов ТОР (иерархия класс → группа → модель → артикул).';
COMMENT ON COLUMN tor_classifier.id IS 'Суррогатный первичный ключ.';
COMMENT ON COLUMN tor_classifier.parent_id IS
  'Родительский узел классификатора; NULL для корневых классов.';
COMMENT ON COLUMN tor_classifier.code IS 'Код узла, уникальный в пределах родителя.';
COMMENT ON COLUMN tor_classifier.name IS 'Наименование узла классификатора.';
COMMENT ON COLUMN tor_classifier.kind IS 'Уровень узла в классификаторе.';
COMMENT ON COLUMN tor_classifier.path IS
  'Материализованный путь из идентификаторов; поддерживается триггером, вручную не изменяется.';
COMMENT ON COLUMN tor_classifier.is_active IS
  'Признак действующего узла; деактивация предпочтительнее удаления.';
COMMENT ON CONSTRAINT uq_tor_classifier_parent_code ON tor_classifier IS
  'Код узла уникален среди потомков одного родителя.';
COMMENT ON CONSTRAINT ck_tor_classifier_not_own_parent ON tor_classifier IS
  'Узел не может быть собственным родителем.';

CREATE INDEX ix_tor_classifier_path ON tor_classifier USING gist (path);
COMMENT ON INDEX ix_tor_classifier_path IS
  'Индекс для запросов поддерева классификатора (оператор <@).';

-- Derive `path` from the parent path and the new id.
CREATE OR REPLACE FUNCTION set_classifier_path() RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  v_parent_path ltree;
BEGIN
  IF NEW.id IS NULL THEN
    NEW.id := nextval(pg_get_serial_sequence('tor_classifier', 'id'));
  END IF;

  IF NEW.parent_id IS NULL THEN
    NEW.path := NEW.id::text::ltree;
  ELSE
    SELECT path INTO v_parent_path FROM tor_classifier WHERE id = NEW.parent_id;
    IF v_parent_path IS NULL THEN
      RAISE EXCEPTION 'Родительский узел % не найден', NEW.parent_id
        USING ERRCODE = 'foreign_key_violation';
    END IF;
    NEW.path := v_parent_path || NEW.id::text::ltree;
  END IF;

  RETURN NEW;
END;
$$;

COMMENT ON FUNCTION set_classifier_path() IS
  'Вычисляет материализованный путь узла классификатора при вставке.';

CREATE TRIGGER trg_tor_classifier_path
  BEFORE INSERT ON tor_classifier
  FOR EACH ROW EXECUTE FUNCTION set_classifier_path();

CREATE TRIGGER trg_tor_classifier_audit
  AFTER INSERT OR UPDATE OR DELETE ON tor_classifier
  FOR EACH ROW EXECUTE FUNCTION audit_normative_change();

CREATE TABLE work_type (
  id        bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  parent_id bigint REFERENCES work_type (id) ON DELETE RESTRICT,
  code      text NOT NULL,
  name      text NOT NULL,
  is_active boolean NOT NULL DEFAULT true,
  CONSTRAINT uq_work_type_code UNIQUE (code),
  CONSTRAINT ck_work_type_code_not_blank CHECK (length(btrim(code)) > 0),
  CONSTRAINT ck_work_type_name_not_blank CHECK (length(btrim(name)) > 0)
);

COMMENT ON TABLE work_type IS
  'Открытый классификатор видов работ ТО и ремонта (ТОР).';
COMMENT ON COLUMN work_type.id IS 'Суррогатный первичный ключ.';
COMMENT ON COLUMN work_type.parent_id IS 'Родительский вид работ; NULL для корневых видов.';
COMMENT ON COLUMN work_type.code IS 'Уникальный код вида работ.';
COMMENT ON COLUMN work_type.name IS 'Наименование вида работ.';
COMMENT ON COLUMN work_type.is_active IS
  'Признак действующего вида работ; деактивация предпочтительнее удаления.';
COMMENT ON CONSTRAINT uq_work_type_code ON work_type IS 'Код вида работ уникален.';

CREATE TRIGGER trg_work_type_audit
  AFTER INSERT OR UPDATE OR DELETE ON work_type
  FOR EACH ROW EXECUTE FUNCTION audit_normative_change();

-- Down Migration

DROP TRIGGER IF EXISTS trg_work_type_audit ON work_type;
DROP TABLE IF EXISTS work_type;
DROP TRIGGER IF EXISTS trg_tor_classifier_audit ON tor_classifier;
DROP TRIGGER IF EXISTS trg_tor_classifier_path ON tor_classifier;
DROP FUNCTION IF EXISTS set_classifier_path();
DROP TABLE IF EXISTS tor_classifier;
DROP TYPE IF EXISTS classifier_kind;
```

### 1795712981000_templates.sql

_A template is an ordered sequence of classified works with declared resource_

```sql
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
```

### 1795712982000_equipment_instance.sql

_Completes the object model required by FR-002 and FR-003: a physical unit is either_

```sql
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
```

### 1795712983000_plans.sql

_The central invariant (FR-010, SC-004): once a plan is issued, a later change to the_

```sql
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
```

### 1795712984000_allow_emergency_work.sql

_The original freeze guard refused every INSERT on a non-draft plan, which also_

```sql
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
```

### 1795712985000_roles.sql

_This is the minimum needed for authorization to work: the session carries role codes_

```sql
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
```

### 1795712986000_parameters.sql

_The assignment requires the storage model itself to support constraints on parameter_

```sql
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
```

### 1795712987000_comment_audit_log_id.sql

_Found by `scripts/build-stage4-description.mjs`, which reports every column without a_

```sql
-- Migration: add the missing comment on audit_log.id.
--
-- Found by `scripts/build-stage4-description.mjs`, which reports every column without a
-- COMMENT ON. The constitution and DR-007 require a comment on every column, and this
-- one was missed when the table was created.
--
-- Rollback path: dropping a comment is non-destructive but loses the description, so the
-- Down section re-comments it identically rather than removing it.

-- Up Migration

COMMENT ON COLUMN audit_log.id IS 'Суррогатный первичный ключ.';

-- Down Migration

COMMENT ON COLUMN audit_log.id IS 'Суррогатный первичный ключ.';
```

### 1795712988000_org_model.sql

_Implements T072 and T073: the tables that let the ТОР model be tailored to a specific_

```sql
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
```

### 1795712989000_role_constraint_null_scope.sql

_The original constraint `(role_id, scope_kind, scope_id, expression)` does not prevent_

```sql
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
```

### 1795712990000_role_assignment_null_scope.sql

_A role assignment in the whole scope has scope_id NULL, and UNIQUE treats NULLs as_

```sql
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
```

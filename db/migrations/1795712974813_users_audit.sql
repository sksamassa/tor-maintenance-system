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

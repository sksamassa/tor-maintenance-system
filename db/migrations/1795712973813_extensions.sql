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

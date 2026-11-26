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

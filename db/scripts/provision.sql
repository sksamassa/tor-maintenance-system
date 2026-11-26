-- Provision the LOCAL PostgreSQL 16 instance for the ТОиР application.
--
-- Run once, as a superuser, BEFORE the first `pnpm db:migrate`:
--
--   psql -U postgres -h 127.0.0.1 -v app_password="'choose-a-password'" \
--        -f db/scripts/provision.sql
--
-- The password is passed as a psql variable so that no credential is ever stored
-- in this file or in the repository. Nothing here is destructive: re-running it is
-- safe, because each object is created only when absent.

\set ON_ERROR_STOP on

-- Application role. LOGIN only; it owns the two databases and nothing else.
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'tor_app') THEN
    CREATE ROLE tor_app LOGIN;
    RAISE NOTICE 'created role tor_app';
  ELSE
    RAISE NOTICE 'role tor_app already exists';
  END IF;
END
$$;

-- Set (or reset) the password from the psql variable.
ALTER ROLE tor_app PASSWORD :'app_password';

-- Databases: development and an isolated one for integration tests.
SELECT 'CREATE DATABASE tor_dev OWNER tor_app'
WHERE NOT EXISTS (SELECT 1 FROM pg_database WHERE datname = 'tor_dev')\gexec

SELECT 'CREATE DATABASE tor_test OWNER tor_app'
WHERE NOT EXISTS (SELECT 1 FROM pg_database WHERE datname = 'tor_test')\gexec

-- The application needs to create extensions (ltree, citext) in its own databases.
ALTER ROLE tor_app CREATEDB;
GRANT ALL PRIVILEGES ON DATABASE tor_dev TO tor_app;
GRANT ALL PRIVILEGES ON DATABASE tor_test TO tor_app;

\echo 'Provisioned: role tor_app, databases tor_dev and tor_test.'
\echo 'Next: copy .env.example to .env and set DATABASE_URL / TEST_DATABASE_URL.'

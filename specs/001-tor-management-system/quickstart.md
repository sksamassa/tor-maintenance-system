# Quickstart: ТОиР Management System

**Feature**: `001-tor-management-system`  
**Spec**: [spec.md](spec.md) | **Plan**: [plan.md](plan.md) | **Data model**: [data-model.md](data-model.md) | **Contract**: [contracts/openapi.yaml](contracts/openapi.yaml)  
**Date**: 2026-11-26  
**Audience**: a developer or reviewer with this repository checked out on the verified Windows machine described below.

This is the runnable validation guide for the ТОиР (техническое обслуживание и ремонт) management application. It takes a clean checkout to a running system, then walks eight validation scenarios (VS-1 … VS-8) that together prove the feature end-to-end: authoring the normative base, generating and freezing plans, recording parameter readings and repairs, enforcing role constraints, extending the classifier through configuration, and matching the served OpenAPI contract.

It is a guide only. It contains no application code, no model/service/controller bodies, no schema migrations, and no test-suite source. The commands below are the interface the implementation must expose; the expected outcomes are the acceptance criteria.

Domain terms are used in their Russian form where they are the vocabulary of the system: **ТОиР** (the maintenance-and-repair system), **ТО** (maintenance), **ремонт** (repair), **шаблон ТО** (maintenance template), **экземпляр** (equipment instance), and **нормативные данные** (normative data). UI labels and seeded domain values are Russian; the explanatory prose is English.

## Stack under test

| Layer | Technology | What this guide relies on |
|---|---|---|
| Language | TypeScript in `strict` mode | `pnpm typecheck` gate; no `any` |
| Framework | Next.js 15 App Router, React Server Components | server-side data access; `/api/openapi.json` route |
| Database | PostgreSQL 16.2 | local instance on `127.0.0.1:5432`; `tor_dev` and `tor_test` |
| Data access | Kysely — typed SQL builder, never string-concatenated SQL | typed queries; no ad-hoc SQL in application code |
| Migrations | node-pg-migrate, hand-written SQL, `COMMENT ON` for every table, column, and constraint | `pnpm db:migrate`; traceability via [data-model.md](data-model.md) |
| Validation and contract | Zod schemas as the single source of truth, converted to OpenAPI 3.1; served at `/api/openapi.json` | `pnpm openapi:validate`; ajv contract tests |
| UI | TailwindCSS + shadcn/ui (Radix) | keyboard-navigable forms used in the manual UI paths |
| Auth | Auth.js credentials provider + Argon2id | `/login`; seeded demo accounts |
| Tests | Vitest (unit + integration), ajv (contract), Playwright (E2E) | commands in [§4](#4-test-commands) |

## 1. Prerequisites

### 1.1 Verified machine state

These are the only supported local conditions for this guide. Do not assume alternatives.

| Item | Verified state | Confirm with |
|---|---|---|
| Node.js | v24.21.0 | `node -v` |
| pnpm | Available through the bundled Node.js runtime | `pnpm -v` |
| PostgreSQL | 16.2; Windows service `postgresql-x64-16` is **RUNNING**; listens on `127.0.0.1:5432` | `Get-Service postgresql-x64-16`; `pg_isready -h 127.0.0.1 -p 5432` |
| Docker CLI | 25.0.3 installed; **daemon is not running** | `docker version` shows only the client; `docker info` fails |
| Shell | Windows PowerShell (`pwsh`) | all commands below are PowerShell |

### 1.2 Provision PostgreSQL (one-time team prerequisite)

> **Team action required.** The `postgres` superuser password is not known on this machine. Provisioning cannot proceed until someone with Windows administrator rights supplies that password or performs the local reset in [§6.1](#61-postgresql-authentication-failure). The application never connects as the superuser; `tor_app` is the only role it uses.

1. Confirm the service and port:

   ```powershell
   Get-Service postgresql-x64-16 | Select-Object Status, StartType
   & "C:\Program Files\PostgreSQL\16\bin\pg_isready.exe" -h 127.0.0.1 -p 5432
   ```

   Expected: `Status` is `Running`; `pg_isready` reports `accepting connections`. If `psql` and `pg_isready` are on `PATH`, omit the full directory.

2. Connect as the superuser:

   ```powershell
   & "C:\Program Files\PostgreSQL\16\bin\psql.exe" -h 127.0.0.1 -p 5432 -U postgres -d postgres
   ```

3. At the `psql` prompt, create the application role and the two databases:

   ```sql
   CREATE ROLE tor_app LOGIN;
   \password tor_app
   CREATE DATABASE tor_dev  OWNER tor_app ENCODING 'UTF8' TEMPLATE template0;
   CREATE DATABASE tor_test OWNER tor_app ENCODING 'UTF8' TEMPLATE template0;
   \c tor_dev
   GRANT ALL ON SCHEMA public TO tor_app;
   \c tor_test
   GRANT ALL ON SCHEMA public TO tor_app;
   \q
   ```

   `\password` prompts twice and stores a SCRAM hash; it is safe to repeat. If the role or a database already exists, skip that statement. Choose a strong machine-local password and keep it in the team secret store. `template0` prevents inheriting objects from a modified template.

4. Verify the application role can connect to both databases. The prompt asks for the `tor_app` password, so it does not land in shell history:

   ```powershell
   & "C:\Program Files\PostgreSQL\16\bin\psql.exe" -h 127.0.0.1 -p 5432 -U tor_app -d tor_dev -c "select current_user, current_database();"
   & "C:\Program Files\PostgreSQL\16\bin\psql.exe" -h 127.0.0.1 -p 5432 -U tor_app -d tor_test -c "select current_user, current_database();"
   ```

   Expected: `tor_app` / `tor_dev` and `tor_app` / `tor_test`. When you put the password into `.env`, percent-encode URL-reserved characters (see [§6.1](#61-postgresql-authentication-failure)).

### 1.3 Docker caveat

Docker CLI 25.0.3 is installed, but the Docker daemon is not running. `docker info` fails, so Testcontainers cannot start containers today. Integration tests therefore run against the dedicated local database `tor_test` through `TEST_DATABASE_URL`; Docker is not on the critical path. Testcontainers remains an optional path only after the daemon is started (see [§6.3](#63-docker-dependent-testcontainers-failing-because-the-daemon-is-down)).

## 2. Environment configuration

### 2.1 `.env.example`

Create `.env.example` at the repository root with exactly these variables:

```dotenv
# .env.example — tracked template. Copy to .env and fill locally. Never commit .env.
DATABASE_URL=postgresql://tor_app:CHANGE_ME@127.0.0.1:5432/tor_dev
TEST_DATABASE_URL=postgresql://tor_app:CHANGE_ME@127.0.0.1:5432/tor_test
AUTH_SECRET=CHANGE_ME_GENERATE_A_32_BYTE_BASE64URL_VALUE
NODE_ENV=development
```

| Variable | Used by | Rule |
|---|---|---|
| `DATABASE_URL` | app runtime, `pnpm db:migrate`, `pnpm db:seed` | must name `tor_dev`; connect only as `tor_app` |
| `TEST_DATABASE_URL` | `pnpm test:integration`, contract and E2E fixtures | must name `tor_test`; never point at `tor_dev` |
| `AUTH_SECRET` | Auth.js session signing | at least 32 random bytes; unique per environment |
| `NODE_ENV` | test harness and tooling scripts | `development` locally; test runners set `test`; never `production` in a local file |

Next.js manages `NODE_ENV` for the dev server itself; the value here is consumed by the test and database scripts.

### 2.2 Create `.env`

```powershell
Copy-Item .env.example .env
node -e "console.log(require('node:crypto').randomBytes(32).toString('base64url'))"
```

Paste the generated value as `AUTH_SECRET` and replace both `CHANGE_ME` placeholders with the `tor_app` password. The migration, seed, test, and app scripts load `.env` from the repository root. If you use a different filename, export the variables in the shell before running any command.

> **`.env*` is gitignored.** `.gitignore` excludes every `.env*` file, with one tracked exception for `.env.example` (`!.env.example`). A filled `.env`, any `.env.local`, and any backup are local-only. Credentials and `AUTH_SECRET` must never be committed, pasted into issues, written into seed fixtures, or returned in error responses. If one leaks, rotate the `tor_app` password and `AUTH_SECRET` immediately.

Secret-handling rules that the validation run also checks:

- The application connects as `tor_app`, never as `postgres`.
- Demo account passwords are entered at seed time and stored only as Argon2id hashes; plaintext is never written to the repository or logs.
- Local credentials are shared through the team secret store, not through the repository or chat.

## 3. Setup and run

Run all commands from the repository root.

### 3.1 Install

```powershell
node -v            # v24.21.0
pnpm -v
pnpm install --frozen-lockfile
```

Expected: installation completes and the lockfile is unchanged. Use the pnpm provided by the bundled runtime; do not install a second package-manager major. Use `pnpm install` without `--frozen-lockfile` only when intentionally updating dependencies.

### 3.2 Apply migrations

```powershell
pnpm db:migrate
```

Expected: node-pg-migrate applies every pending hand-written SQL migration to `tor_dev`; a second run reports no pending migrations. Every migration states its rollback path, and every table, column, and constraint carries `COMMENT ON`.

Optional schema-documentation spot-check (supports SC-008; full entity/field detail lives in [data-model.md](data-model.md)):

```powershell
& "C:\Program Files\PostgreSQL\16\bin\psql.exe" -h 127.0.0.1 -p 5432 -U tor_app -d tor_dev -c "SELECT count(*) AS tables_without_comment FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = 'public' AND c.relkind = 'r' AND c.relname <> 'pgmigrations' AND obj_description(c.oid, 'pg_class') IS NULL;"
```

Enter the `tor_app` password when prompted; it is not stored in the command or in an environment variable.

Expected: `tables_without_comment = 0` for application tables. `node-pg-migrate`'s `pgmigrations` bookkeeping table is excluded because it is migration infrastructure, not a domain entity.

Expected: `tables_without_comment = 0`.

### 3.3 Seed the worked examples

```powershell
pnpm db:seed
```

Expected: the seed creates the worked examples listed in [§3.6](#36-worked-example-fixtures). It is idempotent — rerunning it restores the fixtures to their baseline without creating duplicates. It refuses to run unless the target database is `tor_dev` and `NODE_ENV` is not `production`. It prompts once for a development-only demo password of at least 12 characters and stores only Argon2id hashes; the plaintext is never written to disk.

### 3.4 Start the app

```powershell
pnpm dev
```

Expected: the server prints `Local: http://127.0.0.1:3000`. Open `/login` and sign in with one of the demo accounts in [§3.6](#36-worked-example-fixtures). All data pages and data endpoints require a session; unauthenticated data requests redirect to `/login` or return `401`. The contract endpoint `/api/openapi.json` is the deliberate exception: it exposes schema, not data, and is readable without a session.

### 3.5 View the API contract and docs

```powershell
$doc = Invoke-RestMethod http://127.0.0.1:3000/api/openapi.json
$doc.openapi
$doc.paths.PSObject.Properties.Name
```

Or open `http://127.0.0.1:3000/api/openapi.json` in a browser and paste the JSON into any OpenAPI 3.1 viewer. No separate docs server is required; the JSON is authoritative. Zod schemas are the single source of truth: the contract is generated from them, checked in at [contracts/openapi.yaml](contracts/openapi.yaml), and served at `/api/openapi.json`. `pnpm openapi:validate` fails if the checked-in contract drifts from the generated one.

### 3.6 Worked-example fixtures

Demo accounts (all use the demo password entered at seed time):

| Role | Account | Used in |
|---|---|---|
| Методист (methodologist) | `methodologist@tor.example` | VS-1, VS-4, VS-6 |
| Планировщик (planner) | `planner@tor.example` | VS-2, VS-4, VS-7 |
| Инженер (engineer) | `engineer@tor.example` | VS-3, VS-7 |
| Администратор (administrator) | `admin@tor.example` | VS-5, VS-6 |
| Исполнитель (executor) | `executor@tor.example` | manual exploration |

Seeded domain fixtures:

| Fixture | Baseline value | Used in |
|---|---|---|
| Equipment model | `Насос центробежный НЦ-100` | VS-2, VS-4, VS-7 |
| Component | `Торцевое уплотнение НЦ-100` | VS-2, VS-7 |
| Instance | `НЦ-100, зав. № 0007` | VS-2 … VS-7 |
| Model-scope template | `ТО-1 квартальное`: 5 ordered works, 90-day interval | VS-2, VS-4, VS-7 |
| Component-scope template | `ТО торцевого уплотнения`: 2 ordered works, 180-day interval | VS-2, VS-7 |
| Equipment model for authoring | `Компрессор винтовой КВ-50`, with no template | VS-1 |
| Numeric parameter | `Давление на выходе`, range 0.40–0.80 МПа | VS-3, VS-7 |
| Enum parameter | `Состояние торцевого уплотнения`: `норма`, `износ`, `течь` | VS-3 |
| Fault | `Течь торцевого уплотнения` (`F-LEAK-01`) | VS-7 |
| Role | `Слесарь-ремонтник`, constraint `RC-PV-01` (допуск к сосудам под давлением) | VS-5 |
| Eligible employee | `Пётр Смирнов` (has the pressure-vessel permit) | VS-5 |
| Ineligible employee | `Иван Петров` (no pressure-vessel permit) | VS-5 |
| Classifier node | `Насосное оборудование` (parent for the VS-6 subclass) | VS-6 |

These labels are the seed contract. If the worked examples are renamed, update this table and the E2E tags in the same change; the assertions are about behavior, not labels.

## 4. Test commands

| Level | Command | What it proves | Preconditions |
|---|---|---|---|
| Unit | `pnpm test:unit` | normative-rule evaluation, range and enum validation, scheduling math | none; no database |
| Integration | `pnpm test:integration` | repositories, migrations, and transactions against a real PostgreSQL instance | `TEST_DATABASE_URL` → `tor_test`; Docker **not** required |
| Contract | `pnpm test:contract` | responses conform to the OpenAPI 3.1 document via ajv | app bootable; `tor_test`; no manual server |
| E2E | `pnpm test:e2e` | the critical flows of [§5](#5-validation-scenarios) through the UI | `pnpm exec playwright install chromium` once; `tor_test` |
| Non-browser aggregate | `pnpm test` | unit + integration + contract | as above |
| Quality gate | `pnpm quality` | typecheck, lint, test, OpenAPI validation, dependency audit, production build | `.env`; `tor_test` for integration |

E2E notes:

- Playwright starts its own application server on port `3100` against `TEST_DATABASE_URL`, applies migrations, and seeds isolated fixtures. It does not use `tor_dev` and does not need `pnpm dev`.
- Each scenario is tagged, so it can be run alone: `pnpm test:e2e --grep "@vs-1"`.
- If Playwright must reuse a running server, point it at a `tor_test`-backed instance only; never let E2E fall through to the `tor_dev` dev server.

Integration notes:

- The harness applies pending migrations to `TEST_DATABASE_URL` and truncates tables between tests. It is destructive to `tor_test` by design.
- It refuses to run if `TEST_DATABASE_URL` names anything other than `tor_test` or equals `DATABASE_URL`. Never point `TEST_DATABASE_URL` at `tor_dev`.
- Docker is not required. Testcontainers is opt-in with `TESTCONTAINERS=1` and only works once the daemon is running (see [§6.3](#63-docker-dependent-testcontainers-failing-because-the-daemon-is-down)).

### 4.1 Aggregate quality gate

```powershell
pnpm quality
```

This runs, in order:

```text
pnpm typecheck
pnpm lint
pnpm test                 # unit + integration + contract
pnpm openapi:validate
pnpm audit --audit-level high
pnpm build
```

Pass conditions:

- Exit code `0` and no skipped tests.
- Lint has zero warnings.
- Coverage is at least 80% overall and exactly 100% for normative-rule evaluation and parameter-range validation.
- No high or critical dependency advisories.
- The production build completes.
- `pnpm test:e2e` is run separately before a demo because it needs a browser; it is a release gate, not a silent omission from the aggregate.

## 5. Validation scenarios

Each row gives both the manual UI path and a tagged E2E command; use either, but the expected outcome is the same. E2E scenarios are independent: each tag seeds its own fixtures against `tor_test`. Manual scenarios are written as a sequence against `tor_dev` — VS-4 reuses VS-2's plan and VS-7 reuses VS-3's reading — so if you run one in isolation, create its referenced prerequisite first. For a manual run, sign in with the account named in the row, use the seeded `НЦ-100` instance unless another fixture is named, and record the observed result in [§5.2](#52-run-record). Baseline commands: `pnpm db:migrate && pnpm db:seed`, then `pnpm dev`.

| ID | Spec anchor | Precondition and walkthrough (command or UI path) | Expected observable outcome |
|---|---|---|---|
| **VS-1** | SC-001; FR-006, FR-007 | Signed in as **Методист**. UI: `/classifiers` → `Компрессор винтовой КВ-50` → `Шаблоны ТО` → `Создать`. Name it `ТО-1 компрессора`; add five works in this order: очистка корпуса, проверка креплений, замена масла, проверка натяжения ремня, проверка предохранительного клапана. Give each work its required resources, save, and reopen the template. Start a timer when the form opens and stop when the reopened template is fully visible. Command: `pnpm test:e2e --grep "@vs-1"`. | The reopened template lists the five works in exactly the entered order, each with its resources. A reload, and optionally a sign-out/sign-in, retrieves the same order and values: the template is unchanged. Authoring plus retrieval takes **under 10 minutes** (SC-001). The template is scoped to the model, not to a component. |
| **VS-2** | SC-002; FR-016 | Signed in as **Планировщик**. UI: `/instances` → `НЦ-100, зав. № 0007` → `Планы ТО` → `Сформировать план`; period `2027-01-01` – `2027-03-31`; submit and time it. Command: `pnpm test:e2e --grep "@vs-2"`. | The plan contains every applicable work from the model-scope and component-scope templates — baseline 5 model-scope + 2 component-scope, i.e. 7 lines with no prior executions — each with a due date or interval, its required resources, and its scope label. No applicable work is missing. Generation takes **under 2 minutes** (SC-002). The plan opens as `Черновик`. |
| **VS-3** | SC-003; FR-011, FR-012, FR-013 | Signed in as **Инженер**. UI: `/instances/<id>/parameters`; record `Давление на выходе` = `0.60` (control), then `0.39`, `0.81`, and `1.20` МПа, source `Ручной ввод`, with the current time. Then submit `Состояние торцевого уплотнения` = `разрушено` through the reading-creation operation in [contracts/openapi.yaml](contracts/openapi.yaml), bypassing the UI select. Command: `pnpm test:e2e --grep "@vs-3"`. | `0.60` is accepted with no flag. `0.39`, `0.81`, and `1.20` are stored and immediately flagged `Вне допуска`, with time and source visible. `разрушено` is rejected with a 4xx validation error listing the permitted values (`норма`, `износ`, `течь`), and no reading is stored. Flagging happens 100% of the time; an out-of-enum value is accepted 0% of the time (SC-003). |
| **VS-4** | SC-004; FR-010, FR-026 | Signed in as **Планировщик**. Open the VS-2 plan and `Выпустить` it; record the work rows and due dates. Sign in as **Методист** and change `ТО-1 квартальное`: interval 90 → 30 days and append a sixth work, `Проверка соосности`; save. Reopen the issued plan and preview a new plan for the same period. Command: `pnpm test:e2e --grep "@vs-4"`. | The issued plan is unchanged — same work set and order, due dates, and resources; it remains `Выпущен`. A newly generated plan shows the new 30-day spacing and the sixth work, proving the rule change actually took effect. The audit trail records the normative change with actor, time, and before/after values (SC-004). |
| **VS-5** | SC-005; FR-022, FR-023 | Signed in as **Администратор**. UI: `/organization/roles` → `Слесарь-ремонтник` → `Назначения`. Assign `Пётр Смирнов` (has the permit) — expected to succeed. Then assign `Иван Петров` (no permit) — expected to fail. Command: `pnpm test:e2e --grep "@vs-5"`. | The eligible assignment is saved. The ineligible assignment is rejected with a 4xx response that names the violated constraint by code and title (`RC-PV-01` — `Требуется допуск к сосудам под давлением`), and no assignment row is created. Rejection happens 100% of the time (SC-005). |
| **VS-6** | SC-006; FR-001, FR-004 | Signed in as **Администратор** (or **Методист**); note the current `git status --short`; the dev server is running. UI: `/classifiers` → `Насосное оборудование` → add subclass `Насос шестерённый`; add parameters `Давление нагнетания` (0.20–0.60 МПа) and `Состояние муфты` (enum `норма`, `износ`). Under that subclass add an equipment model `Ш-25`, create an instance `Ш-25 № 001`, and record `0.10` (expected flag) and `0.30` (expected accept). Do not edit source, restart, or rebuild. Command: `pnpm test:e2e --grep "@vs-6"`; then compare `git status --short`. | The new subclass, its parameters, and its constraints are immediately usable: `0.10` is flagged `Вне допуска`, `0.30` is accepted. No application source or migration changes appear in `git status --short`, no rebuild, and no restart. The extension required zero code changes (SC-006). |
| **VS-7** | FR-014, FR-015, FR-019 | Signed in as **Инженер**. UI: `/instances/<id>/history`; find the `1.20` МПа reading from VS-3 and its `Вне допуска` flag. Open the plan and snapshot the template's work list. Add a `Внеплановый ремонт` with reason `Течь торцевого уплотнения`, fault `F-LEAK-01`, and today's date; save. Reopen the template. Command: `pnpm test:e2e --grep "@vs-7"`. | The instance history shows the out-of-tolerance reading with its timestamp and source, and the linked fault `F-LEAK-01` alongside the maintenance records. The plan contains the emergency repair, visibly marked `Внеплановый`, linked to the fault, and distinct from planned and completed work. The template's work list is identical to the snapshot; no template change appears in the audit trail (FR-014, FR-019). |
| **VS-8** | SC-009; Constitution §III (OpenAPI source of truth) | With the app running, execute the VS-8 block in [§5.1](#51-vs-8-contract-check), then run `pnpm openapi:validate` and `pnpm test:contract`. | `/api/openapi.json` parses; the `openapi` field is `3.1.x`; every data route implemented for this feature appears in `paths`. `openapi:validate` exits `0` and the checked-in [contracts/openapi.yaml](contracts/openapi.yaml) matches the generated contract. Contract tests pass with zero ajv violations for both success and error responses, including the VS-3 rejection and the VS-5 rejection. |

### 5.1 VS-8 contract check

```powershell
$doc = Invoke-RestMethod http://127.0.0.1:3000/api/openapi.json
if ($doc.openapi -notmatch '^3\.1\.') { throw "Expected OpenAPI 3.1.x, got $($doc.openapi)" }
"OpenAPI $($doc.openapi); $(($doc.paths.PSObject.Properties | Measure-Object).Count) paths"

pnpm openapi:validate
pnpm test:contract
```

Expected: no exception; the document reports OpenAPI `3.1.x`; both commands exit `0`; the contract suite asserts the documented schema for the endpoints exercised by VS-1 … VS-7.

### 5.2 Run record

| Scenario | Result (Pass/Fail) | Evidence (screenshot, report, or request/response) | Elapsed |
|---|---|---|---|
| VS-1 |  |  |  |
| VS-2 |  |  |  |
| VS-3 |  |  |  |
| VS-4 |  |  |  |
| VS-5 |  |  |  |
| VS-6 |  |  |  |
| VS-7 |  |  |  |
| VS-8 |  |  |  |

**Done when**: all eight scenarios are recorded as Pass with evidence, `pnpm quality` exits `0`, `pnpm test:e2e` exits `0`, VS-6 shows no source change, and VS-8 shows an OpenAPI 3.1 document with zero ajv violations. A passing command with an unobserved expected outcome is not a pass.

## 6. Troubleshooting

These are the three failures most likely on this machine. Fix the cause, then rerun the exact command that failed.

### 6.1 PostgreSQL authentication failure

Symptoms:

- `password authentication failed for user "tor_app"`
- `role "tor_app" does not exist` or `database "tor_dev" does not exist`
- `SASL: SCRAM-SERVER-FIRST-MESSAGE: client password must be a string`
- `ECONNREFUSED 127.0.0.1:5432`

Diagnose:

```powershell
Get-Service postgresql-x64-16
& "C:\Program Files\PostgreSQL\16\bin\pg_isready.exe" -h 127.0.0.1 -p 5432
& "C:\Program Files\PostgreSQL\16\bin\psql.exe" -h 127.0.0.1 -p 5432 -U tor_app -d tor_dev -c "select 1;"
```

If `psql` prompts and `select 1` works, the role and password are correct and the fault is in the URL. If it fails, resolve the cause:

- **Role or database missing**: rerun the provisioning in [§1.2](#12-provision-postgresql-one-time-team-prerequisite). Check login and ownership as a superuser:

  ```sql
  SELECT rolname, rolcanlogin FROM pg_roles WHERE rolname = 'tor_app';
  SELECT datname, pg_get_userbyid(datdba) FROM pg_database WHERE datname IN ('tor_dev', 'tor_test');
  ```

  Expected: `tor_app` can log in and owns both databases.

- **Wrong password**: as a superuser, run `\password tor_app` and enter a new password, then update `.env`.
- **Unencoded URL characters**: percent-encode reserved characters in `DATABASE_URL` and `TEST_DATABASE_URL` — `@` → `%40`, `:` → `%3A`, `/` → `%2F`, `?` → `%3F`, `#` → `%23`, `[` → `%5B`, `]` → `%5D`, `%` → `%25`. A password made of letters, digits, `-`, and `_` avoids the problem.
- **`pg_hba.conf` rejects the connection**: the IPv4 local line should be `host all all 127.0.0.1/32 scram-sha-256`. After editing, restart the service as administrator: `Restart-Service postgresql-x64-16`, or run `SELECT pg_reload_conf();` as a superuser.
- **Superuser password unknown**: reset it locally. As a Windows administrator, find the data directory, temporarily set the IPv4 local line in `pg_hba.conf` to `trust`, restart the service, run `psql -h 127.0.0.1 -U postgres -d postgres`, execute `ALTER ROLE postgres PASSWORD '<new-strong-password>';`, restore the original authentication method (normally `scram-sha-256`), restart, and confirm the password prompt returns.

  ```powershell
  (Get-CimInstance Win32_Service -Filter "Name='postgresql-x64-16'").PathName
  ```

  The default data directory is `C:\Program Files\PostgreSQL\16\data\pg_hba.conf`. Do this only on a machine you control, revert immediately, and never commit the new password.

### 6.2 Port 5432 or 3000 already in use

Symptoms: `EADDRINUSE`, `listen tcp 127.0.0.1:3000: bind: Only one usage of each socket address is normally permitted`, or PostgreSQL `could not bind ... Address already in use`.

Diagnose:

```powershell
Get-NetTCPConnection -State Listen -LocalPort 5432,3000 -ErrorAction SilentlyContinue |
  Select-Object LocalPort, OwningProcess
Get-Process -Id <pid> | Select-Object Id, ProcessName, Path
```

Confirm the process before stopping it. `netstat -ano | Select-String ':3000|:5432'` is an equivalent fallback.

Resolutions:

- **Port 3000**: stop the stale `pnpm dev` or Node process if it is yours (`Stop-Process -Id <pid>`), or start on another port with `pnpm dev -- -p 3001` and use the printed URL. Do not kill an unrelated process.
- **Port 5432**: if the listener is the verified `postgres.exe` service, leave it alone; if the service is stopped, start it as administrator with `Start-Service postgresql-x64-16`. If a second PostgreSQL instance or a Docker port mapping holds 5432, stop that listener or change its port. If you change PostgreSQL's port, update both `DATABASE_URL` and `TEST_DATABASE_URL`. The verified local service must remain the one on `127.0.0.1:5432`.
- **Port 3100**: E2E fails if its dedicated port is occupied. Stop the stale process or change the E2E port in the Playwright configuration; do not redirect E2E to the `tor_dev` server.

Expected: one listener per port, and `pnpm dev` prints `Local: http://127.0.0.1:3000`.

### 6.3 Docker-dependent Testcontainers failing because the daemon is down

Symptoms:

- `Cannot connect to the Docker daemon at npipe:////./pipe/docker_engine`
- `Could not find a working container runtime strategy`
- A Testcontainers timeout or `DockerClientProviderStrategy` error
- `docker info` exits with an error while `docker version` shows only the 25.0.3 client

Diagnose:

```powershell
docker version   # client 25.0.3; server section errors
docker info      # fails while the daemon is stopped
```

Resolution:

1. Do not use Testcontainers today. Make sure the opt-in is not set, then run the local path:

   ```powershell
   Remove-Item Env:TESTCONTAINERS -ErrorAction SilentlyContinue
   if (-not $env:TEST_DATABASE_URL) { throw 'TEST_DATABASE_URL is not set' }
   "Target database: $(([uri]$env:TEST_DATABASE_URL).AbsolutePath.Trim('/'))"   # must print tor_test
   pnpm test:integration
   ```

   Expected: the suite passes against `tor_test` with Docker stopped. If it still tries Docker, unset `TESTCONTAINERS` in the current shell and rerun; do not point it at `tor_dev`.

2. Optional path after starting the daemon: start the Docker daemon the way Docker is installed on this machine (for example, launch Docker Desktop if that is the installation), wait until `docker info` succeeds and `docker version` shows a server, then opt in:

   ```powershell
   $env:TESTCONTAINERS = '1'
   pnpm test:integration
   Remove-Item Env:TESTCONTAINERS
   ```

   Testcontainers mode is opt-in; the local `tor_test` path remains the default so this machine and CI work without Docker. Starting the daemon may also bind port 5432 if a container publishes it — check [§6.2](#62-port-5432-or-3000-already-in-use) if that happens.

## 7. Traceability pointer

Entity, field, relationship, and constraint detail — including which table backs each entity and where its `COMMENT ON` lives — is in [data-model.md](data-model.md). The request/response contract for every endpoint, including the error shapes used by VS-3 and VS-5, is in [contracts/openapi.yaml](contracts/openapi.yaml). This guide deliberately does not duplicate either document. If this guide and those artifacts disagree, those artifacts are authoritative and this guide is the defect; update it in the same change.

Requirements and success criteria: [spec.md](spec.md). Delivery plan: [plan.md](plan.md). Engineering obligations: [constitution](../../.specify/memory/constitution.md).

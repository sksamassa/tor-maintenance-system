# Tasks: ТОиР Management System and Explanatory Report

**Input**: Design documents from `/specs/001-tor-management-system/`

**Prerequisites**: [plan.md](./plan.md), [spec.md](./spec.md), [research.md](./research.md),
[data-model.md](./data-model.md), [contracts/](./contracts/), [quickstart.md](./quickstart.md)

**Tests**: Included and REQUIRED. The project constitution (Principle V) mandates test-first
implementation, 80% overall line coverage, and 100% coverage for normative-rule evaluation and
parameter-range validation. Test tasks precede implementation within each story and MUST fail first.

**Organization**: Tasks are grouped by user story so each can be implemented, tested, and demonstrated
independently. Database is local PostgreSQL 16 (service `postgresql-x64-16`); no Docker is required.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Can run in parallel (different files, no dependencies)
- **[Story]**: User story this task belongs to (US1…US5)
- Every task names its exact file path

## Path Conventions

Single Next.js application per [plan.md](./plan.md): `app/` for routes, `src/` for domain and shared code,
`db/` for migrations, procedures and seeds, `tests/` for the four test levels, `docs/` for report artifacts.

---

## Phase 1: Setup (Shared Infrastructure)

**Purpose**: Project initialization and toolchain

- [X] T001 Create the pnpm project scaffold: `package.json` with scripts (`dev`, `build`, `lint`,
  `typecheck`, `test:unit`, `test:integration`, `test:contract`, `test:e2e`, `openapi:validate`, `db:migrate`,
  `db:seed`), `tsconfig.json` with `strict`, `noUncheckedIndexedAccess`, `noImplicitOverride`,
  `noUnusedLocals`, `app/` and `src/` directories per plan.md
- [X] T002 [P] Configure ESLint in `eslint.config.mjs`: `@typescript-eslint/no-explicit-any` as error,
  `complexity` max 10, `max-lines` 300 for `src/domain/**`, `max-lines-per-function` 50, and
  `no-restricted-imports` forbidding `@/domain/*/internal/*` from outside its own context
- [X] T003 [P] Configure Prettier and `.editorconfig` for consistent formatting (`prettier.config.mjs`,
  `.editorconfig`)
- [X] T004 [P] Create `.gitignore` excluding `node_modules/`, `.next/`, `coverage/`, `*.tsbuildinfo`,
  `.env`, `.env.*` (but keeping `.env.example`), `~$*` (Word lock files), and `docs/diagrams/**/*.png`
  build output
- [X] T005 [P] Create `.env.example` documenting `DATABASE_URL`, `TEST_DATABASE_URL`, `AUTH_SECRET`,
  `NODE_ENV` with no real credentials
- [X] T006 [P] Configure Vitest in `vitest.config.ts` with two projects: `unit` (`tests/unit/**`) and
  `integration` (`tests/integration/**`, loading `.env.test`)
- [X] T007 [P] Configure Playwright in `playwright.config.ts` targeting `http://127.0.0.1:3000` with a
  seeded database
- [X] T008 Initialize Tailwind CSS 4 and shadcn/ui: `app/globals.css`, `components.json`, and the base
  primitives in `src/ui/components/` (button, input, select, table, dialog, form, toast)
- [X] T009 [P] Create `docs/glossary.md` mapping every domain term to its ГОСТ 18322 term and its code
  identifier (ТО, ремонт, ТОР, шаблон ТО, экземпляр, нормативные данные, and the rest of the model)
- [X] T010 [P] Create `docs/traceability.md` skeleton with the chain columns: use case → class (design) →
  ER table → metadata script → OpenAPI operation → route/page
- [X] T011 [P] Write `README.md` with the run instructions summarised from `quickstart.md` and a pointer to
  the four documents

---

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: Database, auth, error handling, and contract plumbing that every user story needs

**⚠️ CRITICAL**: No user story work can begin until this phase is complete

- [X] T012 Provision the local database: create `db/scripts/provision.sql` creating role `tor_app` and
  databases `tor_dev` and `tor_test`, and document the one-time `psql -U postgres -f db/scripts/provision.sql`
  step in `README.md` (the superuser password is supplied by the operator, never committed)
- [X] T013 Write `db/migrations/1795712973813_extensions.sql` enabling `ltree` and `citext`, with `COMMENT ON` for
  every object and a stated rollback path
- [X] T014 Create the Kysely client in `src/db/client.ts` (single pool per process, `DATABASE_URL` /
  `TEST_DATABASE_URL` selection, typed `Database` interface re-export)
- [X] T015 Define the Kysely table types in `src/db/schema.ts` for all 24 tables and 14 enum types from
  [data-model.md](./data-model.md), including the `ltree` and `citext` column types
- [X] T016 Implement Auth.js v5 credentials authentication in `src/auth/config.ts` with Argon2id
  verification (`@node-rs/argon2`) and a `tor_session` cookie session
- [X] T017 Implement the deny-by-default authorization guard in `src/auth/require-role.ts`: `requireRole(...)`
  throws `UnauthorizedError`/`ForbiddenError` when no session or no matching role, and every route handler
  and server action must call it
- [X] T018 [P] Create the error envelope and domain error types in `src/shared/errors.ts` producing
  `{ error: { code, message, details? } }` for 400/401/403/404/409/422
- [X] T019 [P] Implement cursor pagination helpers in `src/shared/pagination.ts` returning
  `{ items, nextCursor }` per the contract
- [X] T020 Implement the OpenAPI generation pipeline in `src/shared/openapi.ts` (Zod → OpenAPI 3.1 via
  `zod-openapi`) and the route `app/api/openapi.json/route.ts` serving the generated document
- [X] T021 [P] Create shared Zod primitives in `src/shared/zod-primitives.ts` (ids, timestamps, Russian text,
  pagination params, enum mirrors) used by all domains
- [X] T022 Write `db/migrations/1795712974813_users_audit.sql` creating `app_user` and `audit_log` plus the audit
  trigger function that records actor, time, and before/after on normative tables
- [X] T023 Build the base application shell: `app/(app)/layout.tsx` with navigation for the five functional
  areas, `app/(auth)/login/page.tsx` with the sign-in form, and session-aware redirects
- [X] T024 [P] Create the test harness in `tests/helpers/db.ts` (transaction-per-test rollback against
  `tor_test`, explicit `TEST_DATABASE_URL`) and `tests/helpers/auth.ts` (role-authenticated request helper)
- [X] T025 Configure the quality gate script in `scripts/quality-gate.mjs` running typecheck → lint →
  unit/integration tests → OpenAPI validation → `pnpm audit` → build, exiting non-zero on the first failure

**Checkpoint**: Foundation ready — user stories can now be implemented in priority order or in parallel

---

## Phase 3: User Story 1 — Author the normative base of ТОиР (Priority: P1) 🎯 MVP

**Goal**: An open classifier of ТОР objects, an open work classifier, and maintenance templates with
ordered works and their resources

**Independent Test**: Create a model, add a template with three ordered works and resources, retrieve it,
and verify order and resources persist; attempt to delete a referenced work type and verify refusal

### Tests for User Story 1 (REQUIRED — write first, verify they fail) ⚠️

- [X] T026 [P] [US1] Unit test for template work ordering and reference guards in
  `tests/unit/normative/template-order.test.ts` (order preserved by `seq`, not insertion order)
- [ ] T027 [P] [US1] Integration test for classifier and template persistence in
  `tests/integration/normative/templates.test.ts` covering `ck_component_ref` and the unique
  (`classifier_id`, `component_ref`, `version`) pair
- [ ] T028 [P] [US1] Contract test for `/api/v1/classifiers`, `/work-types` and `/templates` in
  `tests/contract/templates.contract.test.ts` asserting responses match
  [contracts/openapi.yaml](./contracts/openapi.yaml) with zero ajv violations

### Implementation for User Story 1

- [X] T029 [US1] Write a new migration from `pnpm db:migrate:create classifier_work_type` creating `tor_classifier` (with `path
  ltree NOT NULL` + GIST index, `kind classifier_kind`), the `path` maintenance trigger, and `work_type`
  with `code text NOT NULL UNIQUE`; every table, column and constraint commented
- [X] T030 [US1] Write a new migration from `pnpm db:migrate:create templates` creating `maintenance_template` (constraint
  `ck_component_ref`), `template_work` (unique `(template_id, seq)`), `resource_type`, and
  `template_work_resource` (unique `(template_work_id, resource_type_id)`, `quantity > 0`)
- [X] T031 [P] [US1] Implement classifier repository in `src/db/repositories/classifier.repository.ts` with
  subtree queries via `path <@` and the article-requires-model-ancestor rule
- [X] T032 [P] [US1] Implement work type repository in `src/db/repositories/work-type.repository.ts`
  including the referenced-deletion guard that raises a conflict mapped to `409`
- [X] T033 [US1] Implement template repository in `src/db/repositories/template.repository.ts` covering
  ordered works, resources, and the model/component scope distinction (depends on T031, T032)
- [X] T034 [US1] Implement the normative service in `src/domain/normative/service.ts` with Zod-validated
  inputs and domain rule enforcement, exposing only through `src/domain/normative/index.ts`
- [X] T035 [P] [US1] Implement API routes `app/api/v1/classifiers/route.ts` and
  `app/api/v1/classifiers/[id]/route.ts` guarded by `requireRole('admin','methodologist')`
- [X] T036 [P] [US1] Implement API routes `app/api/v1/work-types/route.ts` (list/create) and deletion
  refusal path returning `409`
- [X] T037 [US1] Implement API routes `app/api/v1/templates/route.ts`,
  `app/api/v1/templates/[id]/route.ts`, `app/api/v1/templates/[id]/works/route.ts`, and
  `app/api/v1/templates/[id]/works/[workId]/resources/route.ts`
- [X] T038 [P] [US1] Build the classifier screen `app/(app)/classifiers/page.tsx` with a tree view and
  create/edit dialogs using shadcn forms and the Zod schemas
- [X] T039 [P] [US1] Build the template authoring screen `app/(app)/templates/[id]/page.tsx` with ordered
  work rows, resource entry, and drag-free explicit sequencing
- [X] T040 [US1] Seed the worked example normative base in `db/seeds/normative.ts`: compressor model
  `Компрессор винтовой КВ-50`, works, `ТО-1 компрессора` (5 works), component templates, and resource types
- [X] T041 [US1] Record the use case → class → table → route rows for US1 in `docs/traceability.md`

**Checkpoint**: User Story 1 fully functional and independently demonstrable — this is the MVP

---

## Phase 4: User Story 2 — Plan and account for ТОиР work (Priority: P2)

**Goal**: Generate a period plan from the normative base, then record execution, deviations, and unplanned
repairs while keeping issued plans frozen

**Independent Test**: Seed an instance with a template, generate a plan, record execution of one work with
actual resources, then change a normative rule and verify the issued plan is unchanged

### Tests for User Story 2 (REQUIRED — write first, verify they fail) ⚠️

- [ ] T042 [P] [US2] Unit test for applicability resolution and due-date computation in
  `tests/unit/planning/plan-generation.test.ts` with golden fixtures from the reference documents
- [ ] T043 [P] [US2] Integration test for plan issue freezing in
  `tests/integration/planning/plan-freeze.test.ts` asserting the issued plan is byte-identical after a rule
  change (SC-004)
- [ ] T044 [P] [US2] Contract test for `/api/v1/plans` and its work sub-resources in
  `tests/contract/plans.contract.test.ts`

### Implementation for User Story 2

- [X] T045 [US2] Write a new migration from `pnpm db:migrate:create plans` creating `maintenance_plan` (constraint
  `ck_period_order`, exclusion constraint preventing overlapping non-closed plans per instance,
  `normative_snapshot jsonb`), `plan_work` (`ck_deviation_reason`, unique `(plan_id, seq)`),
  `work_execution`, and `resource_consumption`
- [X] T046 [US2] Write the PL/pgSQL plan-issue procedure in `db/functions/issue_plan.sql` that resolves
  applicable works, materialises `plan_work` rows, and stores `normative_snapshot` atomically
- [X] T047 [P] [US2] Implement plan repository in `src/db/repositories/plan.repository.ts` (draft creation,
  issue, read, works listing)
- [X] T048 [P] [US2] Implement execution repository in `src/db/repositories/execution.repository.ts`
  (execution rows and consumption rows, one execution per plan work)
- [X] T049 [US2] Implement the planning service in `src/domain/planning/service.ts` covering generation,
  issue, deviation recording, and emergency work creation with `created_outside_template = true`
- [X] T050 [P] [US2] Implement API routes `app/api/v1/plans/route.ts`, `app/api/v1/plans/[id]/route.ts`,
  `app/api/v1/plans/[id]/issue/route.ts` (issuing an already-issued plan returns `409`), and
  `app/api/v1/plans/[id]/close/route.ts` (only when every work is terminal)
- [X] T051 [P] [US2] Implement API routes `app/api/v1/plans/[id]/works/[...]/route.ts` for work updates and
  `app/api/v1/plans/[id]/works/[workId]/execution/route.ts` for execution recording
- [ ] T052 [P] [US2] Build the plan screen `app/(app)/plans/[id]/page.tsx` showing planned versus actual
  with status badges distinguishing `Внеплановый`, `Отложено`, `Отменено`, `Выполнено`
- [X] T053 [P] [US2] Build the plan generation dialog `app/(app)/plans/new/page.tsx` (instance + period,
  generate, then issue)
- [X] T054 [US2] Seed worked examples in `db/seeds/planning.ts`: instance `НЦ-100 № 0007`, a plan fragment
  for 2027-01-01 – 2027-03-31, and work-accounting records (DR-008)
- [X] T055 [US2] Record the US2 rows in `docs/traceability.md`

**Checkpoint**: User Stories 1 and 2 both work independently; US2 is the first story that produces
operational value

---

## Phase 5: User Story 3 — Control object parameters and their constraints (Priority: P3)

**Goal**: Per-subclass parameter definitions with value constraints, plus readings, diagnostic outcomes and
faults, with constraint violations flagged at the moment of recording

**Independent Test**: Define a numeric range parameter and an enum parameter, record in-range and
out-of-range values, and verify only the out-of-range value is flagged and the invalid enum value rejected

### Tests for User Story 3 (REQUIRED — write first, verify they fail) ⚠️

- [ ] T056 [P] [US3] Unit test for `evaluate_parameter_value` semantics in
  `tests/unit/params/constraints.test.ts` — MUST reach 100% coverage of rule evaluation (Principle V)
- [ ] T057 [P] [US3] Integration test for the `parameter_reading` trigger in
  `tests/integration/params/readings.test.ts` asserting range values are flagged and enum violations raise
- [ ] T058 [P] [US3] Contract test for `/api/v1/parameters` and `/instances/{id}/readings` in
  `tests/contract/parameters.contract.test.ts`, including the `422` rejection shape

### Implementation for User Story 3

- [X] T059 [US3] Write a new migration from `pnpm db:migrate:create parameters` creating `parameter_def`, `parameter_constraint`
  (shape CHECKs per `kind`; at most one active `range` and one active `enum_set`), `parameter_reading`
  (exactly one value column populated), `fault_type`, and `fault_record`
- [X] T060 [US3] Write the PL/pgSQL function `evaluate_parameter_value` and the
  `parameter_reading` BEFORE INSERT/UPDATE trigger in `db/functions/evaluate_parameter_value.sql`
- [ ] T061 [P] [US3] Implement parameter repository in `src/db/repositories/parameter.repository.ts`
  (definitions, constraints, readings, faults)
- [ ] T062 [US3] Implement the params service in `src/domain/params/service.ts`, mapping database
  violations to `422` with the violated constraint in `details`
- [ ] T063 [P] [US3] Implement API routes `app/api/v1/parameters/route.ts`,
  `app/api/v1/parameters/[id]/constraints/route.ts`, and `app/api/v1/instances/[id]/readings/route.ts`
- [ ] T064 [P] [US3] Implement API routes `app/api/v1/fault-types/route.ts` and
  `app/api/v1/instances/[id]/faults/route.ts`
- [ ] T065 [P] [US3] Build the parameter composition screen `app/(app)/parameters/page.tsx` for editing
  per-subclass parameter sets and their constraints
- [ ] T066 [P] [US3] Build the instance history screen `app/(app)/instances/[id]/history/page.tsx` showing
  readings with `Вне допуска` flags, timestamps, sources, and linked faults
- [ ] T067 [US3] Seed parameters and readings in `db/seeds/parameters.ts`: `Давление на выходе`
  (0.20–0.80 МПа), `Состояние торцевого уплотнения` (enum `норма`, `износ`, `течь`), and `F-LEAK-01`
- [ ] T068 [US3] Record the US3 rows in `docs/traceability.md`

**Checkpoint**: User Stories 1–3 independently functional; condition-based maintenance now possible

---

## Phase 6: User Story 4 — Configure the organization model of ТОиР (Priority: P4)

**Goal**: Configurable roles, role constraints, assignments and organization variants, with violating
assignments refused

**Independent Test**: Define a role with a constraint, assign an eligible performer successfully, then
attempt an ineligible assignment and verify it is refused naming the violated constraint

### Tests for User Story 4 (REQUIRED — write first, verify they fail) ⚠️

- [ ] T069 [P] [US4] Unit test for constraint evaluation in `tests/unit/org/role-constraints.test.ts`
- [ ] T070 [P] [US4] Integration test for the assignment validator in
  `tests/integration/org/assignments.test.ts` asserting the typed violation error and no row created (SC-005)
- [ ] T071 [P] [US4] Contract test for `/api/v1/roles`, `/role-constraints`, `/role-assignments` and
  `/org-variants` in `tests/contract/org.contract.test.ts`

### Implementation for User Story 4

- [ ] T072 [US4] Write a new migration from `pnpm db:migrate:create org_model` creating `role`, `role_constraint`,
  `role_assignment`, `org_variant`, and `org_variant_role`
- [ ] T073 [US4] Write the PL/pgSQL role-assignment validator in `db/functions/validate_role_assignment.sql`
  raising a typed error naming the violated constraint
- [ ] T074 [P] [US4] Implement organization repository in `src/db/repositories/org.repository.ts`
- [ ] T075 [US4] Implement the org service in `src/domain/org/service.ts`, mapping constraint violations to
  `409` with the constraint code and title in `details`
- [ ] T076 [P] [US4] Implement API routes `app/api/v1/roles/route.ts`,
  `app/api/v1/role-constraints/route.ts`, `app/api/v1/role-assignments/route.ts`,
  `app/api/v1/org-variants/route.ts`, and `app/api/v1/org-variants/[id]/activate/route.ts`
- [ ] T077 [P] [US4] Build the role configuration screen `app/(app)/settings/roles/page.tsx` with
  constraints and assignment management
- [ ] T078 [US4] Seed roles, constraints and two organization variants in `db/seeds/org.ts`, including
  constraint `RC-PV-01` — `Требуется допуск к сосудам под давлением`
- [ ] T079 [US4] Record the US4 rows in `docs/traceability.md`

**Checkpoint**: All five functional areas of the application are independently functional

---

## Phase 7: User Story 5 — Produce the explanatory report (Priority: P5)

**Goal**: The graded report in `2378__МОПИС_задание_3.2.docx`, structured by the assignment's four work
stages, with every figure generated from a committed source

**Independent Test**: Open the report and verify the title page is preserved, the four stages appear in
order each with its mandated artifact, every figure is numbered and referenced, and formatting complies

### Tests for User Story 5 (REQUIRED) ⚠️

- [ ] T080 [P] [US5] Write the report validator `tests/report/report-structure.test.ts` asserting section
  order, that every figure number appears in body text, and that no figure is orphaned (DR-011)
- [ ] T081 [P] [US5] Write the formatting validator `tests/report/formatting.test.ts` asserting A4 page
  size, margins 30/15/20/20 mm, Times New Roman 14 pt, and ≥30 pages (DR-010)

### Implementation for User Story 5

- [ ] T082 [US5] Author stage 1 diagram sources `docs/diagrams/analysis/objects-tor.puml`,
  `work-structure.puml`, `rules-constraints.puml`, `planning.puml` — one set per sampled source document,
  suffixed by document short name (DR-003)
- [ ] T083 [P] [US5] Author stage 2 diagram sources `docs/diagrams/usecases/configure-model.puml`,
  `classifiers.puml`, `templates.puml`, `parameters.puml`, `planning-accounting.puml` with use case
  descriptions (DR-004)
- [ ] T084 [P] [US5] Author stage 3 diagram sources `docs/diagrams/design/objects-classes.puml`,
  `normative-classes.puml`, `params-classes.puml`, `planning-classes.puml`, `org-classes.puml` with
  attributes and operations (DR-005)
- [ ] T085 [US5] Author stage 4 ER diagram source `docs/diagrams/storage/er.puml` in Object-Relational
  (Metric) form derived from the timestamped migrations in `db/migrations/` (DR-006)
- [ ] T086 [US5] Build the figure renderer `scripts/render-diagrams.mjs` producing PNGs into
  `docs/diagrams/out/` and a manifest `docs/diagrams/manifest.json` of figure numbers to files
- [ ] T087 [US5] Build the report assembler `docs/report/build_report.py` using python-docx to fill
  `2378__МОПИС_задание_3.2.docx` while preserving the title page, inserting figures from the manifest, and
  writing the four stages, testing section, conclusion, sources, and both appendices (DR-002, DR-008, DR-009)
- [ ] T088 [US5] Write the metadata-script appendix to `docs/report/appendix-1-metadata.md` from
  the timestamped migrations in `db/migrations/` and `db/functions/*.sql` with comments intact (DR-007)
- [ ] T089 [US5] Write the testing section to `docs/report/section-testing.md` from the integration test run
  of the SQL procedures (DR-009)
- [ ] T090 [US5] Complete `docs/traceability.md` for the report chain and cross-check every DR in
  `spec.md` against a report section or appendix
- [ ] T091 [US5] Run `pnpm test -- tests/report/report-structure.test.ts tests/report/formatting.test.ts` and
  confirm both validators pass against the built report

**Checkpoint**: Both deliverables — application and report — are complete and mutually consistent

---

## Phase 8: Polish & Cross-Cutting Concerns

**Purpose**: Hardening and consistency across all stories

- [ ] T092 [P] Run the full quality gate `node scripts/quality-gate.mjs` and fix every failure
- [ ] T093 [P] Verify `pnpm audit` reports no high or critical vulnerabilities and wire that check into
  `scripts/quality-gate.mjs` (Principle I)
- [ ] T094 [P] Add ADRs in `docs/adr/` for the six most consequential decisions from
  [research.md](./research.md) (D2, D3, D5, D6, D7, D9)
- [ ] T095 [P] Complete `docs/glossary.md` and confirm terminology consistency across UI strings, schema
  comments, and the report (FR-027)
- [ ] T096 [P] Externalise all Russian UI strings into `src/ui/messages/ru.ts` so no user-facing text is
  hard-coded in logic (constitution, technology constraints)
- [ ] T097 Accessibility pass: keyboard navigation and labels on all forms, verified and fixed across
  `app/(app)/**/page.tsx` (WCAG 2.1 AA)
- [ ] T098 Verify every file in `src/domain/**` is ≤300 lines, every function ≤50 lines, and complexity
  ≤10, with the thresholds enforced in `eslint.config.mjs`; refactor violations
- [ ] T099 Run the full [quickstart.md](./quickstart.md) validation suite VS-1 … VS-8 and record the results
  in its §5.2 run record
- [ ] T100 Final review: confirm all 27 FR and 11 DR rows in `docs/traceability.md` point at real artifacts,
  and that `.env`, Word lock files, and diagram build output are untracked

---

## Dependencies & Execution Order

### Phase Dependencies

- **Setup (Phase 1)**: No dependencies — start immediately
- **Foundational (Phase 2)**: Depends on Phase 1 — BLOCKS all user stories
- **User Stories (Phases 3–7)**: All depend on Phase 2; then proceed in priority order P1 → P5, or in
  parallel where staffing allows
- **Polish (Phase 8)**: Depends on all chosen stories being complete

### User Story Dependencies

- **US1 (P1)**: After Phase 2. No story dependencies. **This is the MVP.**
- **US2 (P2)**: After Phase 2. Reads US1's normative data at runtime but is testable with seeded data
  from T040; it does not import US1 internals (Principle II)
- **US3 (P3)**: After Phase 2. Uses the classifier from US1 for subclass scoping; parameter control is
  testable independently against a seeded subclass
- **US4 (P4)**: After Phase 2. Fully independent of US1–US3 (configuration data only)
- **US5 (P5)**: Diagrams can start after Phase 2 using the data model; the assembled report needs the
  schema (T029–T085) and test results (T090) to be final

### Within Each Story

- Tests MUST be written and FAIL before implementation (Principle V)
- Migrations before repositories; repositories before services; services before routes; routes before UI
- Story must be independently demonstrable at its checkpoint before the next priority starts

### Parallel Opportunities

- Setup: T002–T007, T009–T011 run in parallel after T001
- Foundational: T018, T019, T021, T024 in parallel; T013–T017, T022–T025 are sequential on schema/config
- US1: tests T026–T028 together; then T031/T032 parallel, T038/T039 parallel
- US2: T047/T048 parallel; T050/T051 parallel; T052/T053 parallel
- US3: T056–T058 together; T063/T064 parallel; T065/T066 parallel
- US4: T074/T076 parallel; T077 parallel with T078
- US5: T083/T084 parallel after T082; T085 after migrations; T086–T091 sequential
- Polish: T092–T096 parallel, then T097–T100

---

## Parallel Example: User Story 1

```text
# Tests first — expect failure:
Task: "Unit test for template work ordering in tests/unit/normative/template-order.test.ts"
Task: "Integration test for classifier and template persistence in tests/integration/normative/templates.test.ts"
Task: "Contract test for /api/v1/templates in tests/contract/templates.contract.test.ts"

# Then the parallel repository pair:
Task: "Implement classifier repository in src/db/repositories/classifier.repository.ts"
Task: "Implement work type repository in src/db/repositories/work-type.repository.ts"
```

---

## Implementation Strategy

### MVP First (User Story 1 Only)

1. Complete Phase 1 (Setup) and Phase 2 (Foundational) — the gate
2. Complete Phase 3 (US1) — normative base
3. **STOP and VALIDATE**: run VS-1 from [quickstart.md](./quickstart.md) and demo the classifier and
   template authoring
4. This alone satisfies the P1 slice and produces report-worthy artefacts

### Incremental Delivery

1. Setup + Foundational → foundation ready
2. US1 → validate → demo (MVP)
3. US2 → validate VS-2/VS-4 → demo operational planning
4. US3 → validate VS-3/VS-7 → demo condition-based control
5. US4 → validate VS-5 → demo governed organization model
6. US5 → build and validate the report → both graded deliverables complete
7. Polish → gate, audit, accessibility, quickstart sweep

### Parallel Team Strategy

With three team members (the title page names three students):

1. Everyone completes Setup + Foundational
2. Then: A owns US1→US2 (the value chain), B owns US3, C owns US4 then US5 diagrams
3. US5 assembly is a single-owner task (T087) to avoid concurrent edits to one DOCX

### Stopping Points

The priority ordering makes a truncated effort coherent rather than half-built. Valid stopping points are
the end of US1 (handbook), US2 (planning), or US3 (control) — each leaves a demonstrable system plus a
report that describes exactly what was built.

---

## Notes

- [P] = different files, no dependencies on incomplete tasks
- [Story] labels map tasks to user stories for traceability and for `docs/traceability.md`
- Every task names a concrete file path so it can be executed without further design decisions
- Constraint names from [data-model.md](./data-model.md) are quoted verbatim in Tasks T029, T030, T045,
  T059, T072 so the schema matches the ER diagram the report presents
- Commit after each task or logical group; the git extension's auto-commit hooks remain disabled
- Never commit `.env`, `~$*` Word lock files, or `docs/diagrams/out/`

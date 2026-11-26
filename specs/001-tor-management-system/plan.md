# Implementation Plan: ТОиР Management System and Explanatory Report

**Branch**: `001-tor-management-system` | **Date**: 2026-11-26 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `/specs/001-tor-management-system/spec.md`

## Summary

Build a configurable ТОиР (техническое обслуживание и ремонт) management web application and, in
parallel, the graded explanatory report that documents it. The application maintains an open classifier
of ТОР objects, a normative base of work classifiers and maintenance templates with rules and constraints,
per-subclass parameter definitions with value constraints, planning and accounting of maintenance work,
and a configurable organization model. The report follows the assignment's four-stage «Содержание работы»
and supplies the analysis models, use-case diagrams, design class diagrams, ER diagrams, commented metadata
scripts, worked examples, and SQL procedure test results.

Technical approach: one Next.js 15 (App Router) application in TypeScript, with five domain modules that
mirror the functional areas, talking to PostgreSQL 16 through a typed SQL builder over hand-written SQL
migrations. Zod schemas are the single source of truth and are converted to the OpenAPI 3.1 contract. All
mutations are authorized server-side on a deny-by-default basis.

## Technical Context

**Language/Version**: TypeScript 5.7 (strict, `noUncheckedIndexedAccess`, `noImplicitOverride`) on Node.js
24, targeting Next.js 15 App Router with React 19

**Primary Dependencies**: Next.js 15, React 19, Tailwind CSS 4, shadcn/ui (Radix UI primitives), Kysely
(typed SQL builder), node-pg-migrate (SQL-first migrations), Zod + zod-openapi, Auth.js v5 (credentials),
`@node-rs/argon2`, TanStack Table, react-hook-form with the Zod resolver

**Storage**: PostgreSQL 16 (local service `postgresql-x64-16`, port 5432), databases `tor_dev` and
`tor_test`, `ltree` extension for the open classifier hierarchy. Schema changes are hand-written SQL
migrations that carry `COMMENT ON` for every table, column, and constraint, plus PL/pgSQL procedures for
normative-data maintenance.

**Testing**: Vitest for unit and integration tests, ajv for contract tests against the OpenAPI document,
Playwright for end-to-end flows. Integration tests run against a real dedicated PostgreSQL database
(`tor_test`) — never a mock. Testcontainers remains documented as an optional path because the Docker
daemon is not running on this machine.

**Target Platform**: Server-rendered web application on Node.js; desktop browsers as the primary target;
single-organization deployment with a Russian-language interface

**Project Type**: Web application — one Next.js project with five domain modules, a dedicated SQL layer,
and report artifacts under `docs/`

**Performance Goals**: Generate a period plan for one instance in under 2 s (SC-002 allows 2 min end to end);
serve list and detail pages with server render under 300 ms on educational data volumes; keep template
authoring responsive with 5+ ordered works and their resources

**Constraints**: API reads p95 under 500 ms; mutations validated at the trust boundary with Zod; secrets
only from environment variables; no external identity provider or enterprise system integration; WCAG 2.1 AA
keyboard navigability for forms; report formatted A4, Times New Roman 14 pt, margins 30/15/20/20 mm, at
least 30 pages

**Scale/Scope**: tens of equipment models, hundreds of instances, five bounded contexts, roughly 40
views/screens, planning horizons of months, single organization, ~15 seeded reference entities

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| Principle | Gate | Planned evidence | Status |
|---|---|---|---|
| I. Security by Default | Every endpoint and server action authenticates and authorizes before data access; deny-by-default | A single `requireRole()` guard wraps every route handler and server action; a route with no declared role fails closed. Kysely parameterizes all SQL; Zod validates every trust boundary; secrets via `process.env` only; Argon2id; audit rows written in the same transaction as normative mutations; `pnpm audit` in the gate | PASS |
| II. Domain-Aligned Modularity | Five bounded contexts; no internal cross-imports; one canonical type per concept | `src/domain/{objects,normative,params,planning,org}` with an `index.ts` public surface per context; ESLint `no-restricted-imports` forbids reaching into another context's internals; shared domain types live in `src/domain/shared`; glossary in `docs/glossary.md`; files ≤300 lines, functions ≤50, complexity ≤10 enforced by ESLint | PASS |
| III. Code Quality and Type Safety | TS strict, no `any`, OpenAPI as contract source of truth, zero-warning lint, review gate | `strict` + `noUncheckedIndexedAccess`; `@typescript-eslint/no-explicit-any` as error; Zod → OpenAPI generated at build time and served at `/api/openapi.json`; Prettier and ESLint in CI; Conventional Commits | PASS |
| IV. Model-to-Implementation Traceability | Use case → class → ER → SQL → OpenAPI → code, with a maintained mapping | `docs/traceability.md` maps every use case and FR/DR to its class, table, script, operation and route; every table and column carries `COMMENT ON`; terminology from ГОСТ 18322 in `docs/glossary.md`; report artifacts in `docs/report/` generate figures from committed sources | PASS |
| V. Test-First Verification | Tests precede implementation; coverage 80% overall and 100% for rule evaluation and parameter validation; four test levels; deterministic | Vitest unit tests for rule evaluation and constraint validation with golden fixtures from the reference documents; integration tests on `tor_test`; ajv contract tests; Playwright E2E for the planning and accounting flows | PASS |

No gate failures. Nothing in this plan requires a Complexity Tracking entry.

**Re-check after Phase 1 design**: PASS. The data model in [data-model.md](./data-model.md) keeps the five
contexts separable, the contract in [contracts/openapi.yaml](./contracts/openapi.yaml) enforces authorization
on every operation, and the storage model supports value constraints on parameters (DR-006) through
first-class constraint tables rather than application-only checks.

## Project Structure

### Documentation (this feature)

```text
specs/001-tor-management-system/
├── plan.md              # This file
├── research.md          # Phase 0 decisions
├── data-model.md        # Phase 1 entities, tables, constraints
├── quickstart.md        # Phase 1 validation guide
├── contracts/
│   └── openapi.yaml     # Phase 1 API contract
├── checklists/
│   └── requirements.md  # Spec quality checklist
└── tasks.md             # Phase 2 output (/speckit-tasks — not created here)
```

### Source Code (repository root)

```text
app/                              # Next.js App Router — thin route layer
├── (auth)/login/
├── (app)/
│   ├── classifiers/
│   ├── instances/
│   ├── templates/
│   ├── parameters/
│   ├── plans/
│   └── settings/roles/
└── api/
    ├── v1/                         # route handlers mirroring contracts/openapi.yaml
    └── openapi.json/               # generated contract endpoint

src/
├── domain/
│   ├── objects/                    # classifier, equipment model, instance
│   ├── normative/                  # work types, templates, rules
│   ├── params/                     # parameter defs, constraints, readings, faults
│   ├── planning/                   # plans, plan works, executions, consumption
│   ├── org/                        # roles, constraints, assignments, variants
│   └── shared/                     # glossary terms, Result types, domain errors
├── db/
│   ├── schema.ts                   # Kysely table types
│   ├── client.ts                   # pool + Kysely instance
│   └── repositories/               # one per context
├── auth/                           # session, requireRole guard, RBAC map
├── shared/                         # Zod primitives, pagination, error envelope
└── ui/                             # shadcn components, DataTable, form fields

db/
├── migrations/                     # timestamped SQL with COMMENT ON
├── functions/                      # PL/pgSQL normative procedures
└── seeds/                          # worked examples from the report

docs/
├── glossary.md                     # ГОСТ 18322 terminology map
├── traceability.md                 # use case → class → table → script → operation
├── adr/                            # architecture decision records
├── diagrams/                       # *.puml sources + rendered *.png
└── report/                         # DOCX build script and figure manifest

tests/
├── unit/                           # rule evaluation, constraint validation, golden fixtures
├── integration/                    # repositories and procedures against tor_test
├── contract/                       # ajv validation of responses vs openapi.yaml
└── e2e/                            # Playwright critical flows
```

**Structure Decision**: A single Next.js application rather than a separate backend service. The constitution
requires privileged data access to stay server-side, which the App Router provides directly, and a second
deployable would add operational cost with no benefit at this scale. Separation is enforced by module
boundaries instead of by process boundaries: the five `src/domain/*` contexts are the seams that the report's
class models and the ER model describe, so the code structure and the graded diagrams stay aligned.

### Report workstream

The report runs alongside the application, not after it. Each of the assignment's four stages produces its
mandated result, and each figure is generated from a committed source under `docs/diagrams/` so that a model
change can be re-rendered rather than redrawn (Principle IV).

| Stage | Artifact | Source of truth in this repo | Requirement |
|---|---|---|---|
| 1. Анализ исходных данных и ЛА | Description of source data; analysis class models per source document | `docs/diagrams/analysis/*.puml` derived from the conceptual families in [data-model.md](./data-model.md) | DR-003 |
| 2. Функциональные требования | Use case diagrams with component descriptions | `docs/diagrams/usecases/*.puml` covering the five functional areas | DR-004 |
| 3. Модель классов этапа проектирования | Class diagrams with attributes and operations | `docs/diagrams/design/*.puml` mirroring the five domain contexts | DR-005 |
| 4. Модель хранения в среде СУБД | ER diagrams plus commented metadata scripts | `db/migrations/*.sql` and `db/functions/*.sql` rendered as ER figures | DR-006, DR-007 |

Framing sections: title page preserved, annotation (RU) and summary (EN), introduction, testing section with
the SQL procedure results (DR-009), conclusion, list of sources, Appendix 1 with the metadata scripts, and
Appendix 2 with the worked ТОиР examples (DR-008). Formatting is validated against A4, 30/15/20/20 mm margins,
Times New Roman 14 pt and the 30-page minimum (DR-010), and every figure is numbered and referenced from the
body text (DR-011).

## Complexity Tracking

> **Fill ONLY if Constitution Check has violations that must be justified**

No violations. No entries required.

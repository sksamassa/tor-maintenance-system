# Phase 0 Research: ТОиР Management System

All Technical Context unknowns are resolved below. No `NEEDS CLARIFICATION` markers remain in
[plan.md](./plan.md).

## Environment findings (verified on this machine)

| Fact | Value | Consequence |
|---|---|---|
| Node.js | v24.21.0 | Next.js 15 runs natively; no transpile shim needed |
| pnpm | available via bundled runtime | Use pnpm workspaces-free single package |
| PostgreSQL | 16.2, service `postgresql-x64-16` RUNNING on 127.0.0.1:5432 | Real database available for integration tests |
| PostgreSQL superuser password | **unknown / not yet provisioned** | Team must create role and databases before first migrate |
| Docker | CLI 25.0.3 present, **daemon not running** | Testcontainers unusable today; integration tests target the local instance |

## D1 — Application shape: single Next.js app with domain modules

**Decision**: One Next.js 15 App Router application; five bounded contexts under `src/domain/`, each exposing
a narrow public surface via `index.ts`.

**Rationale**: The constitution requires privileged data access and authorization to remain server-side,
which the App Router provides without a second deployable. Module seams give the same separation that a
service split would, at a fraction of the operational cost for a single-organization deployment.

**Alternatives considered**: Separate NestJS/Express backend + React SPA — rejected: double deployment,
duplicated validation, and no benefit at this scale. tRPC — rejected: it does not emit a REST/OpenAPI
contract, and OpenAPI is a graded requirement.

## D2 — Data access: Kysely over hand-written SQL migrations

**Decision**: Kysely as the typed SQL builder in application code; node-pg-migrate with hand-written SQL
migration files; PL/pgSQL functions for normative procedures.

**Rationale**: The assignment explicitly requires metadata scripts with comments and testable SQL
procedures. Generated schema migrations make `COMMENT ON` and procedure bodies awkward to control.
Kysely keeps every query parameterized (satisfying Principle I) while `schema.ts` keeps types honest
(satisfying Principle III).

**Alternatives considered**: Prisma — rejected: generated migrations and a query engine obscure the SQL
that is itself a deliverable, and raw SQL injection points bypass the typed layer. Drizzle — viable, but
its migration generator favors generated DDL over the hand-audited scripts the report must show. Raw `pg`
with hand-rolled row mappers — rejected: no type safety, and type drift is exactly what Principle III
forbids.

## D3 — Contract-first with Zod as the single source of truth

**Decision**: Define Zod schemas per operation; derive the OpenAPI 3.1 document from them with
`zod-openapi` at build time; serve it at `/api/openapi.json`; validate every request with the same schema;
validate responses in contract tests with ajv.

**Rationale**: One definition cannot drift from itself. Writing the YAML first and generating types creates
two sources that diverge silently; the constitution declares the OpenAPI document the single source of
truth for the HTTP contract, and generating it from the validators makes that literally true.

**Alternatives considered**: Hand-written `openapi.yaml` + `openapi-typescript` for client types — rejected:
drift risk between spec and validators. ts-rest — good typing but weaker OpenAPI output control and a less
common ecosystem for shadcn-heavy UIs.

## D4 — Authentication and authorization: signed cookie + Argon2id + deny-by-default guard

> **Revised during implementation.** Auth.js v5 was the original choice and was
> replaced; see `docs/adr/0001-replace-authjs-with-signed-cookie-session.md`. The
> decision below is kept for context, with the replacement noted at the end of this
> section.

**Decision**: Auth.js v5 with a credentials provider, Argon2id password hashing, sessions in a signed cookie,
role claims in the session, and a single `requireRole(...roles)` guard used by every route handler and
server action. A missing role declaration throws, so the default is closed.

**Rationale**: No external identity provider is in scope (spec Assumptions), so a credentials provider is the
smallest correct mechanism. Centralizing the guard means authorization cannot be forgotten per-route, which is
how deny-by-default is actually achieved rather than merely intended.

**Alternatives considered**: Hand-rolled JWT sessions — rejected: needless attack surface and rotation logic.
OAuth provider — rejected: no IdP exists for this assignment.

## D5 — Classification hierarchy: `ltree` materialized paths

**Decision**: The single open classifier stores a `path ltree` column alongside `parent_id`; subtree queries
use the `<@` operator.

**Rationale**: The model must support an open, deep classification of all ТОР objects and query "everything
under this class" for templates and parameters. `ltree` gives indexed ancestor/descendant queries without a
recursive CTE on every read, and it survives inserts anywhere in the tree.

**Alternatives considered**: Adjacency list with recursive CTEs — workable but repeated recursion on every
tree read. Closure table — correct but adds a second table and triggers to maintain for little gain here.

## D6 — Freezing issued plans: normative snapshot in JSONB

**Decision**: On `POST /plans/{id}/issue`, materialize the resolved normative state (applicable works, their
intervals, due dates, and required resources) into `plan_work` rows and store the resolution input in
`maintenance_plan.normative_snapshot`. Rules keep `valid_from`/`valid_to` for history, but issued plans read
only from their own rows.

**Rationale**: SC-004 and FR-010 require that a later normative edit cannot retroactively change an issued
plan. Copying the resolved state makes that invariant structural — there is no join left to drift.

**Alternatives considered**: Full temporal versioning of all normative tables — more faithful in theory, far
more complex, and still requires care in every query. Snapshot-at-issue is simpler and directly testable.

## D7 — Parameter constraint enforcement: database function plus application mapping

**Decision**: Constraints live in `parameter_constraint` rows. A PL/pgSQL function
`evaluate_parameter_value(parameter_def_id, value)` returns `in_tolerance` and a violation reason; a
`BEFORE INSERT` trigger on `parameter_reading` calls it and rejects enumeration violations. The application
maps the raised SQL error to a `422` response with the violated constraint in `details`.

**Rationale**: FR-013 must hold even if a future caller bypasses the API, and DR-006 requires the storage
model itself to support value constraints. Putting the rule in the database makes the invariant independent
of the web layer, while the application still returns a usable error.

**Alternatives considered**: Application-only validation — rejected: unenforceable for scripts and seeds, and
the report's storage model would not actually support constraints. `CHECK` constraints only — cannot express
per-row lookups against the constraint table.

## D8 — Testing strategy given a stopped Docker daemon

**Decision**: Unit tests with Vitest; integration tests against a dedicated `tor_test` database on the local
PostgreSQL 16 instance, each test file wrapped in a transaction that rolls back; contract tests with ajv
against the generated OpenAPI document; E2E with Playwright against a seeded database. Testcontainers is
documented as an optional upgrade in [quickstart.md](./quickstart.md) for when the daemon is available.

**Rationale**: Principle V demands a real PostgreSQL, never a mock, and the docker daemon is down — so the
local instance is the correct real database. Transaction rollback keeps runs deterministic and fast, which is
also a Principle V requirement.

**Alternatives considered**: `pg-mem` — rejected: it does not execute PL/pgSQL, so the procedures that are a
deliverable would go untested. Skipping integration tests — rejected outright by the constitution.

## D9 — Report artifacts: figures from committed sources

**Decision**: Diagrams are kept as text sources under `docs/diagrams/` and rendered to PNG, which a script
inserts into the DOCX template `2378__МОПИС_задание_3.2.docx`; `docs/traceability.md` carries the
requirement-to-artifact map.

**Rationale**: Principle IV requires that a change propagate to dependent artifacts, which is impossible with
figures that exist only inside a Word file. Text sources make the model reviewable in the repository and
regenerable after a change.

**Alternatives considered**: Authoring exclusively in a UML editor and pasting images — rejected as the only
mechanism: it breaks the traceability chain and makes corrections expensive. Note the course guidance
recommends StarUML and Visio; the rendered figures can be redrawn there if the instructor requires those
tools, without changing the model.

## D10 — Deferred scope decision carried into planning

**Decision**: Implement all five functional areas, sequenced by the specification's priority order
(P1 normative base → P2 planning and accounting → P3 parameters and constraints → P4 organization model).

**Rationale**: The clarification round left application breadth unanswered, so the recommended option is
adopted and recorded here rather than assumed silently. Priority ordering means a truncated effort still
leaves a coherent, demonstrable subset instead of five half-built areas.

**Alternatives considered**: Core vertical slice only — still available if the team runs short; the plan's
priority ordering makes that a stopping point rather than a redesign.

## D4a — Revision: signed-cookie session replaces Auth.js

**Decision**: A session is an HMAC-SHA256-signed cookie (`tor_session`) containing the
user id, display name, roles and an expiry, verified in constant time against
`AUTH_SECRET`, with HttpOnly/SameSite=Lax/Secure attributes. Credential checking lives
in a framework-free `authenticate()` shared by the login action and the diagnostic
endpoint.

**Rationale**: Auth.js v5 beta rejected valid credentials in this environment while
every underlying step — database lookup, active flag, Argon2id verification, role
resolution — succeeded when executed in the same server runtime. The remaining
variable was library wiring that could not be inspected. A ~110-line session layer is
auditable in full, keeps Argon2id and fail-closed authorization, and removes the
untestable component.

**Alternatives considered**: continued debugging of Auth.js (rejected: no
reproduction path); Auth.js with `signIn()` bypassed (rejected: keeps the dependency
without the benefit); an off-the-shelf session library (rejected: unnecessary for a
four-field payload).
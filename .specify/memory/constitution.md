# ТОиР Management System Constitution

<!--
Sync Impact Report
==================
Version change: (unratified scaffold) → 1.0.0
Bump rationale: Initial ratification. The previous file was the unmodified Spec Kit
  scaffold: it contained only unfilled placeholder tokens and example comments, with no
  project-specific governance. This document is therefore the first adopted version
  (1.0.0), not a semantic amendment of an existing baseline.
Modified principles: none (all five principles newly defined, no prior titles existed)
  - Principle 1 (was: placeholder) → I. Security by Default (NON-NEGOTIABLE)
  - Principle 2 (was: placeholder) → II. Domain-Aligned Modularity
  - Principle 3 (was: placeholder) → III. Code Quality and Type Safety
  - Principle 4 (was: placeholder) → IV. Model-to-Implementation Traceability
  - Principle 5 (was: placeholder) → V. Test-First Verification
Added sections:
  - Core Principles (five principles defined)
  - Security, Domain and Technology Constraints (was section 2 placeholder)
  - Development Workflow and Quality Gates (was section 3 placeholder)
  - Governance
Removed sections: none
Follow-up TODOs: none — every placeholder token has been resolved
Templates requiring updates: none — dependent templates read this file at runtime
Deferred non-governance intents: none — the request contained no implementation ask
-->

## Core Principles

### I. Security by Default (NON-NEGOTIABLE)

Access control, input validation, and secret handling are architectural requirements, not
features to be added later.

- Every route handler, server action, and API endpoint MUST authenticate the caller and
  authorize the action against an explicit role before touching data. Deny-by-default:
  an endpoint with no declared required role MUST fail closed.
- All database access MUST use parameterized queries or a typed query builder
  (e.g. Kysely, Drizzle, `pg` prepared statements). String-concatenated or
  template-literal SQL is forbidden in application code and in metadata scripts.
- Every value crossing a trust boundary (HTTP body, query string, path param, uploaded
  file) MUST be validated with a schema before use. Schemas live in one shared module and
  are derived from the OpenAPI contract — not duplicated per route.
- Secrets (connection strings, credentials, signing keys) MUST come from environment
  variables or a managed secret store. They MUST NOT appear in source, fixtures, seed
  scripts, logs, or error responses.
- Passwords MUST be stored with Argon2id (or bcrypt with cost ≥ 12). Reversible
  encryption of credentials is forbidden.
- Mutations to normative data (правила и ограничения ТОиР, шаблоны ТОиР) MUST write an
  audit record capturing actor, timestamp, entity, and before/after values in the same
  transaction as the mutation.
- A dependency audit gate MUST pass on every change; any open high or critical
  vulnerability blocks release.
- Security defects are release blockers regardless of remaining schedule.

Rationale: the system encodes maintenance-and-repair norms that justify real work
orders. If a rule can be silently altered or read by the wrong role, every downstream
planning and accounting decision becomes untrustworthy.

### II. Domain-Aligned Modularity

Code structure mirrors the problem domain so that a change in the domain has exactly one
place to land.

- Modules MUST be organized as bounded contexts aligned with the five functional areas:
  classifiers and reference data; normative data and ТОиР templates; functional-object
  subclass parameters; organization model configuration; planning and accounting.
- Cross-context access MUST go through an explicit exported interface. Importing another
  context's internal modules, tables, or types directly is forbidden.
- Each domain concept MUST have exactly one canonical type definition. Duplicated or
  parallel copies of a domain type are forbidden; shared types are imported, never
  re-declared.
- Identifiers in code MUST use the glossary's canonical terms. Domain vocabulary is taken
  from ГОСТ 18322 and captured in `docs/glossary.md`; every new domain term MUST be added
  there in the same change that introduces it.
- Files MUST stay under 300 lines and functions under 50 lines. Cyclomatic complexity
  MUST NOT exceed 10 (enforced by ESLint).
- Comments MUST explain intent and trade-offs, not restate the code. Public modules MUST
  carry a doc comment stating their responsibility and their allowed dependencies.
- Dead code and commented-out blocks are forbidden; unused code is deleted, not disabled.

Rationale: the assignment's five functional areas are genuinely separable, and the
deliverables are judged on a coherent class model. Letting those boundaries erode in code
is what makes a ТОиР system unmaintainable once normative rules multiply.

### III. Code Quality and Type Safety

Quality is enforced mechanically wherever a tool can decide, so that review time is
spent on design rather than on style.

- TypeScript MUST run in `strict` mode, including `noUncheckedIndexedAccess` and
  `noImplicitOverride`. `any` is forbidden; use `unknown` plus explicit narrowing.
  Non-null assertions (`!`) require an adjacent comment justifying the invariant.
- ESLint and Prettier MUST be configured for the whole workspace and MUST pass with zero
  warnings. A disabled rule requires an inline justification naming the reason.
- The OpenAPI document is the single source of truth for the HTTP contract. Types MUST be
  generated from it; hand-maintained request/response types are forbidden. A breaking
  contract change requires a deliberate version bump and a migration note.
- Every change MUST pass type-check, lint, test, and build before merge. Merging with a
  red pipeline is forbidden.
- Commits MUST follow Conventional Commits and be scoped to one logical change. Branch
  names MUST follow the git extension's `{number}-{slug}` convention.
- Every merged change MUST be reviewed by at least one other person against these
  principles; security-sensitive paths (authentication, authorization, normative-rule
  mutation) require a second reviewer.

Rationale: a small academic team cannot rely on institutional memory. Machine-checkable
rules keep the codebase honest when context is thin.

### IV. Model-to-Implementation Traceability (NON-NEGOTIABLE)

The assignment is graded on a chain of models, and the code is only credible if that chain
stays intact as the system evolves.

- Every artifact MUST be traceable along this chain: use case → class (with attributes and
  operations) → ER entity → SQL metadata script → OpenAPI operation → implemented code.
- Every persistent class MUST map to a documented ER entity, and every ER entity MUST have
  a metadata script carrying `COMMENT ON` for tables, columns, and constraints.
- Any change to one link in the chain MUST update the dependent artifacts in the same
  change. Delivering a schema change without its ER update, or a behavior change without
  its use-case update, is an incomplete change.
- A traceability table MUST be maintained in `docs/traceability.md` mapping identifiers
  across the chain, and it MUST be updated whenever an artifact is added or renamed.
- Terminology MUST be identical across the explanatory note (ПЗ), the diagrams, the
  database schema, and the code. A term used in four different forms is a defect.
- Explanatory-note deliverables MUST follow the assignment's formatting constraints:
  Times New Roman, 14 pt, with the required section structure and a minimum length of
  30 pages.

Rationale: grading and defensibility both depend on being able to walk from a stated
requirement to the table that stores it. Drift between model and implementation is the
single most likely failure mode of a modeling assignment with a code component.

### V. Test-First Verification

Business rules are the part of this system that can be wrong in ways users cannot see, so
they are the part that must be proven.

- Tests MUST be written before the implementation for every rule, constraint, and
  scheduling computation, and MUST be observed failing before implementation begins.
- Line coverage MUST be at least 80% overall and exactly 100% for normative-rule
  evaluation and parameter-range validation modules.
- The test suite MUST cover four levels: unit tests for rule evaluation; integration tests
  against a real PostgreSQL instance (containerized, not mocked); contract tests validating
  responses against the OpenAPI schema; end-to-end tests for the critical flows of
  planning and accounting.
- Normative-rule evaluation MUST be verified against golden fixtures derived from the
  reference documents, so that a rule change is visible as an explicit fixture diff.
- Tests MUST be deterministic. A test that fails intermittently MUST be fixed or deleted
  within the same iteration; skipping it is not an acceptable resolution.

Rationale: a planner will trust a computed maintenance interval. Only fixture-backed tests
on the rule engine make that trust defensible.

## Security, Domain and Technology Constraints

The technology stack is mandated by the assignment. Substituting a component requires a
constitution amendment, not an implementation decision.

- **Database**: PostgreSQL as the only system of record. Schema changes MUST be applied
  through versioned, reviewable migrations; every migration MUST state its rollback path.
  Identifiers use `snake_case`. `COMMENT ON` is mandatory for every table, column, and
  constraint.
- **Language**: TypeScript across client and server. Untyped JavaScript is limited to
  build and tooling configuration.
- **Application**: Next.js with server-side data access for privileged operations; secrets
  and authorization decisions MUST remain on the server.
- **UI**: TailwindCSS and Shadcn UI as the component layer. Re-inventing primitives that
  the library provides is forbidden. Form controls MUST remain keyboard-navigable and
  labelled for accessibility.
- **API documentation**: OpenAPI is required and MUST be generated from, or validated
  against, the implemented routes; a stale specification is a defect.
- **Domain standard**: ГОСТ 18322 is the normative reference for terminology and for the
  distinction between maintenance (ТО), repair (ремонт), and the maintenance-and-repair
  system (ТОР).
- **Locale**: user-facing text is Russian and MUST NOT be hard-coded inside logic;
  user-facing strings are externalized to support review by a domain expert.

## Development Workflow and Quality Gates

Work proceeds through the Spec Kit phases in order: specification, clarification, planning,
task breakdown, implementation, analysis. A phase MUST NOT be skipped when a change alters
domain behavior, the persistence model, or the API contract. For a change that alters none
of the three, the plan MUST record why the skipped phases are not applicable.

- Each phase MUST produce its artifact before the next begins; the plan MUST cite the
  specification, and the tasks MUST cite the plan.
- The following gates MUST pass on every change, in this order: type-check, lint, unit and
  integration tests, OpenAPI validation, dependency audit, production build.
- Definition of Done for a change: gates green, review approved, traceability table
  updated, glossary updated if new terms were introduced, and the explanatory note
  section affected by the change updated.
- Significant architectural decisions MUST be recorded as a short ADR in `docs/adr/`
  stating context, decision, and consequences.
- Deviations from any principle MUST be recorded in the plan's Complexity Tracking
  section with the reason and the accepted risk. Silence is not a deviation pathway.

## Governance

This constitution supersedes ad-hoc practice and individual preference. When another
document conflicts with it, this document wins; when it is silent, the plan and ADRs
govern.

- **Amendments** MUST be proposed as a pull request that modifies only this file, includes
  a Sync Impact Report, and states the version bump and its rationale. Amendment requires
  approval from the project owner.
- **Versioning** follows semantic versioning. MAJOR for removal or redefinition of a
  principle or governance rule; MINOR for a new principle or materially expanded guidance;
  PATCH for clarification, wording, or correction that does not change obligations.
  The version line MUST be updated in the same change as the amended sections.
- **Compliance** MUST be verified in every review, and the plan template's compliance
  check MUST be completed before implementation. Unjustified complexity is rejected
  regardless of working code.
- **Review cadence**: compliance is re-checked at every analysis phase and whenever an
  amendment is ratified. Deferred deviations MUST be closed or re-justified at that point.
- **Guidance files**: runtime development guidance lives in the active plan and its ADRs;
  this constitution governs obligations, not tactics.

**Version**: 1.0.0 | **Ratified**: 2026-11-26 | **Last Amended**: 2026-11-26

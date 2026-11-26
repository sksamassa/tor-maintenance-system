# Phase 1 Data Model: ТОиР Management System

PostgreSQL 16, `snake_case` identifiers, every table, column, and constraint carries `COMMENT ON`
(DR-007). The model below is the authority for the ER diagram in stage 4 of the report and for the
metadata scripts in its appendix.

Naming conventions: `id` is `bigint GENERATED ALWAYS AS IDENTITY` unless stated; timestamps are
`timestamptz`; money and quantities that need exactness use `numeric(12,3)`; enums are PostgreSQL
`enum` types so invalid states are unrepresentable.

## Enum types

| Type | Values |
|---|---|
| `classifier_kind` | `class`, `group`, `model`, `article` |
| `identification_type` | `identified`, `batch_member`, `batch_lot` |
| `instance_status` | `active`, `retired` |
| `template_target_kind` | `model`, `component` |
| `template_status` | `draft`, `active`, `retired` |
| `rule_scope_kind` | `template`, `model` |
| `rule_kind` | `periodicity`, `condition`, `parameter_trigger` |
| `parameter_value_type` | `numeric`, `enum`, `boolean` |
| `reading_source` | `manual`, `sensor`, `imported` |
| `constraint_kind` | `range`, `enum_set`, `tolerance` |
| `plan_state` | `draft`, `issued`, `closed` |
| `plan_work_status` | `planned`, `done`, `deferred`, `cancelled`, `emergency` |
| `org_scope_kind` | `work_class`, `equipment`, `storage_system` |
| `audit_action` | `insert`, `update`, `deactivate` |

## Entities

### app_user — actor identity

| Column | Type | Constraints |
|---|---|---|
| id | bigint identity | PK |
| email | citext | UNIQUE NOT NULL |
| password_hash | text | NOT NULL (Argon2id) |
| display_name | text | NOT NULL |
| is_active | boolean | NOT NULL DEFAULT true |
| created_at | timestamptz | NOT NULL DEFAULT now() |

Bounded context: shared. Serves FR-025.

### tor_classifier — the single open classification of all ТОР objects

| Column | Type | Constraints |
|---|---|---|
| id | bigint identity | PK |
| parent_id | bigint | FK → tor_classifier(id) ON DELETE RESTRICT, nullable for roots |
| code | text | NOT NULL, UNIQUE per parent |
| name | text | NOT NULL |
| kind | classifier_kind | NOT NULL |
| path | ltree | NOT NULL, GIST index; derived from parent path + id |
| is_active | boolean | NOT NULL DEFAULT true |

Rules: `kind = 'article'` requires a `model` ancestor; `path` is maintained by trigger and cannot be edited
directly. Bounded context: objects. Serves FR-001, FR-004, SC-006.

### equipment_instance — a specific physical unit

| Column | Type | Constraints |
|---|---|---|
| id | bigint identity | PK |
| classifier_id | bigint | FK → tor_classifier(id) ON DELETE RESTRICT NOT NULL, must be `model` or `article` |
| identification_type | identification_type | NOT NULL |
| serial_number | text | nullable |
| batch_ref | text | nullable |
| status | instance_status | NOT NULL DEFAULT 'active' |
| commissioned_at | date | nullable |
| retired_at | date | nullable |

Constraints:
- `ck_identified_has_serial`: `identification_type = 'identified'` ⇒ `serial_number IS NOT NULL`.
- `ck_batch_has_ref`: `identification_type IN ('batch_member','batch_lot')` ⇒ `batch_ref IS NOT NULL`.
- `uq_serial_per_model`: UNIQUE (`classifier_id`, `serial_number`) where `serial_number IS NOT NULL`.

Bounded context: objects. Serves FR-002, FR-003.

### work_type — open classifier of ТОиР works

| Column | Type | Constraints |
|---|---|---|
| id | bigint identity | PK |
| parent_id | bigint | FK → work_type(id) ON DELETE RESTRICT |
| code | text | NOT NULL, UNIQUE |
| name | text | NOT NULL |
| is_active | boolean | NOT NULL DEFAULT true |

Deletion is refused when referenced by `template_work`, `plan_work`, or `fault_record` (FR-009);
deactivation is offered instead. Bounded context: normative. Serves FR-005, FR-009.

### maintenance_template — route technology for a model or a component

| Column | Type | Constraints |
|---|---|---|
| id | bigint identity | PK |
| target_kind | template_target_kind | NOT NULL |
| classifier_id | bigint | FK → tor_classifier(id) NOT NULL (the model) |
| component_ref | text | nullable; required when `target_kind = 'component'` |
| name | text | NOT NULL |
| version | int | NOT NULL DEFAULT 1 |
| status | template_status | NOT NULL DEFAULT 'draft' |
| valid_from | date | NOT NULL |
| valid_to | date | nullable |

Constraint `ck_component_ref`: `target_kind = 'component'` ⇒ `component_ref IS NOT NULL`. The pair
(`classifier_id`, `component_ref`, `version`) is UNIQUE, keeping model-scope and component-scope templates
distinguishable (FR-007). Bounded context: normative. Serves FR-006, FR-007.

### template_work — ordered works inside a template

| Column | Type | Constraints |
|---|---|---|
| id | bigint identity | PK |
| template_id | bigint | FK → maintenance_template(id) ON DELETE CASCADE |
| work_type_id | bigint | FK → work_type(id) ON DELETE RESTRICT |
| seq | int | NOT NULL, UNIQUE (`template_id`, `seq`) |
| interval_days | int | nullable (periodicity when the rule is periodic) |
| duration_hours | numeric(6,2) | nullable |
| note | text | nullable |

Ordering is explicit in `seq`, never implied by insertion order (SC-001). Bounded context: normative.
Serves FR-006.

### resource_type / template_work_resource — declared resource requirements

`resource_type`: id, code UNIQUE, name, unit. `template_work_resource`: id, template_work_id FK
CASCADE, resource_type_id FK RESTRICT, quantity numeric(12,3) NOT NULL CHECK > 0, UNIQUE
(`template_work_id`, `resource_type_id`). Bounded context: normative. Serves FR-006, FR-020.

### normative_rule — rules and constraints governing applicability

| Column | Type | Constraints |
|---|---|---|
| id | bigint identity | PK |
| scope_kind | rule_scope_kind | NOT NULL |
| scope_id | bigint | NOT NULL (template or classifier id, per scope_kind) |
| rule_kind | rule_kind | NOT NULL |
| expression | text | NOT NULL — opaque DSL parsed and validated by the rule evaluator, not by the schema |
| period_days | int | nullable; required when `rule_kind = 'periodicity'` |
| valid_from | date | NOT NULL |
| valid_to | date | nullable |
| version | int | NOT NULL DEFAULT 1 |

Constraint `ck_periodicity_days`: `rule_kind = 'periodicity'` ⇒ `period_days > 0`. Overlapping validity
windows for the same (`scope_kind`, `scope_id`, `rule_kind`) are rejected by an exclusion constraint.
Bounded context: normative. Serves FR-008, FR-010.

### parameter_def — monitored parameter of a subclass

| Column | Type | Constraints |
|---|---|---|
| id | bigint identity | PK |
| classifier_id | bigint | FK → tor_classifier(id) NOT NULL (the subclass scope) |
| code | text | NOT NULL, UNIQUE (`classifier_id`, `code`) |
| name | text | NOT NULL |
| unit | text | nullable (required when numeric) |
| value_type | parameter_value_type | NOT NULL |
| is_required | boolean | NOT NULL DEFAULT false |

Bounded context: params. Serves FR-004, FR-011.

### parameter_constraint — permitted values

| Column | Type | Constraints |
|---|---|---|
| id | bigint identity | PK |
| parameter_def_id | bigint | FK → parameter_def(id) ON DELETE CASCADE |
| kind | constraint_kind | NOT NULL |
| min_value | numeric(18,6) | nullable |
| max_value | numeric(18,6) | nullable |
| enum_values | text[] | nullable (required when `kind = 'enum_set'`) |
| tolerance | numeric(18,6) | nullable (required when `kind = 'tolerance'`) |
| effective_from | date | NOT NULL DEFAULT current_date |

Shape constraints per `kind`; a parameter may have at most one active `range` and one active `enum_set`.
Bounded context: params. Serves FR-011, DR-006.

### parameter_reading — measured value

| Column | Type | Constraints |
|---|---|---|
| id | bigint identity | PK |
| instance_id | bigint | FK → equipment_instance(id) NOT NULL |
| parameter_def_id | bigint | FK → parameter_def(id) NOT NULL |
| value_num | numeric(18,6) | nullable |
| value_text | text | nullable |
| value_bool | boolean | nullable |
| measured_at | timestamptz | NOT NULL |
| source | reading_source | NOT NULL |
| in_tolerance | boolean | NOT NULL, computed by trigger |
| violation_reason | text | nullable |

Exactly one value column is populated, matching the parameter's `value_type`. A `BEFORE INSERT/UPDATE`
trigger calls `evaluate_parameter_value(...)`, which sets `in_tolerance`/`violation_reason` and raises for
enumeration violations (FR-013). Bounded context: params. Serves FR-012, FR-013, FR-014.

### fault_type / fault_record — fault classification and detection

`fault_type`: id, code UNIQUE, name, is_active. `fault_record`: id, instance_id FK NOT NULL,
fault_type_id FK RESTRICT NOT NULL, work_type_id FK RESTRICT nullable, detected_at timestamptz NOT NULL,
note text. Bounded context: params. Serves FR-015.

### maintenance_plan — issued set of works for an instance and period

| Column | Type | Constraints |
|---|---|---|
| id | bigint identity | PK |
| instance_id | bigint | FK → equipment_instance(id) NOT NULL |
| period_start | date | NOT NULL |
| period_end | date | NOT NULL |
| state | plan_state | NOT NULL DEFAULT 'draft' |
| normative_snapshot | jsonb | nullable until issued |
| issued_at | timestamptz | nullable |
| issued_by | bigint | FK → app_user(id) nullable |

Constraint `ck_period_order`: `period_end >= period_start`. Overlapping plans for the same instance are
permitted (the contract allows them); duplicate work within a single plan is suppressed at generation time
rather than by a constraint. Bounded context: planning. Serves FR-016, FR-010.

### plan_work — one planned work, frozen at issue

| Column | Type | Constraints |
|---|---|---|
| id | bigint identity | PK |
| plan_id | bigint | FK → maintenance_plan(id) ON DELETE CASCADE |
| work_type_id | bigint | FK → work_type(id) RESTRICT NOT NULL |
| template_id | bigint | FK → maintenance_template(id) RESTRICT nullable |
| seq | int | NOT NULL, UNIQUE (`plan_id`, `seq`) |
| due_date | date | nullable |
| due_interval_days | int | nullable |
| required_resources | jsonb | NOT NULL DEFAULT '[]' (snapshot of declared resources) |
| status | plan_work_status | NOT NULL DEFAULT 'planned' |
| deviation_reason | text | nullable |
| created_outside_template | boolean | NOT NULL DEFAULT false |

Constraint `ck_deviation_reason`: `status IN ('deferred','cancelled')` ⇒ `deviation_reason IS NOT NULL`.
Emergency works are added with `status = 'emergency'` and `created_outside_template = true`, leaving the
template untouched (FR-019). Bounded context: planning. Serves FR-016, FR-018, FR-019.

### work_execution / resource_consumption — actual execution

`work_execution`: id, plan_work_id FK NOT NULL, executed_at timestamptz NOT NULL, performed_by bigint
FK app_user NOT NULL, note text. `resource_consumption`: id, work_execution_id FK CASCADE,
resource_type_id FK RESTRICT, quantity numeric(12,3) NOT NULL CHECK >= 0. A work has at most one execution
row (UNIQUE `plan_work_id`) unless reopened. Bounded context: planning. Serves FR-017, FR-020.

### role / role_constraint / role_assignment / org_variant — organization model

`role`: id, code UNIQUE, name, is_active. `role_constraint`: id, role_id FK CASCADE, scope_kind
org_scope_kind NOT NULL, scope_id bigint nullable, expression text NOT NULL (eligibility DSL; FR-022).`role_assignment`: id, role_id FK, user_id FK, scope_kind, scope_id, valid_from, valid_to; a trigger rejects
assignments whose user fails the role's active constraint, raising a typed error the API maps to `409` with
the constraint named (FR-023, SC-005). `org_variant`: id, code UNIQUE, name, is_active.
`org_variant_role`: org_variant_id FK CASCADE, role_id FK RESTRICT, UNIQUE pair — which roles belong to a
variant, so activating a variant selects a role set without code changes (FR-024). Bounded context: org.
Serves FR-021…FR-024.

### audit_log — normative change trail

| Column | Type | Constraints |
|---|---|---|
| id | bigint identity | PK |
| entity | text | NOT NULL |
| entity_id | bigint | NOT NULL |
| action | audit_action | NOT NULL |
| actor_id | bigint | FK → app_user(id) NOT NULL |
| changed_at | timestamptz | NOT NULL DEFAULT now() |
| before | jsonb | nullable |
| after | jsonb | nullable |

Written by trigger on normative tables inside the same transaction as the mutation (Principle I,
FR-026). Bounded context: shared.

## Relationships

| From | To | Cardinality | Meaning |
|---|---|---|---|
| tor_classifier | tor_classifier | 0..1 → 0..* | open hierarchy (parent/child) |
| equipment_instance | tor_classifier | * → 1 | instance belongs to a model/article |
| maintenance_template | tor_classifier | * → 1 | template targets a model |
| template_work | maintenance_template | * → 1 | ordered works of a template |
| template_work | work_type | * → 1 | each work is a classified work type |
| template_work_resource | template_work | * → 1 | declared resources per work |
| template_work_resource | resource_type | * → 1 | resource kinds |
| normative_rule | maintenance_template / tor_classifier | * → 1 | rule scope |
| parameter_def | tor_classifier | * → 1 | parameters belong to a subclass |
| parameter_constraint | parameter_def | * → 1 | permitted values |
| parameter_reading | equipment_instance, parameter_def | * → 1 each | measured values |
| fault_record | equipment_instance, fault_type | * → 1 each | detected faults |
| maintenance_plan | equipment_instance | * → 1 | plan for one instance |
| plan_work | maintenance_plan | * → 1 | works in the plan |
| work_execution | plan_work | 1 → 1 | actual execution |
| resource_consumption | work_execution | * → 1 | consumed resources |
| role_assignment | role, app_user | * → 1 each | who holds which role where |
| role_constraint | role | * → 1 | eligibility limits |

## State transitions

**maintenance_plan**: `draft → issued` (freezes `normative_snapshot` and materializes `plan_work`);
`issued → closed`. Reverting to `draft` is forbidden once issued. Issuing an already-issued plan is a `409`.

**plan_work**: `planned → done | deferred | cancelled`; `emergency` is an entry state for unplanned work that
may then become `done`. Returning to `planned` after `done` requires an explicit reopen and leaves the prior
execution row for history.

**maintenance_template**: `draft → active → retired`. Only `active` templates contribute to plan generation.
Retiring a template does not alter plans already issued from it.

**equipment_instance**: `active → retired`. Retiring raises a warning listing still-planned works; those
works must be resolved before the plan can be closed (edge case in spec).

**parameter_reading**: immutable after insert; a correction is a new reading with a later `measured_at`, so
the control history stays auditable.

## Validation rules derived from the specification

| Rule | Where enforced | Requirement |
|---|---|---|
| An instance must reference a `model` or `article` node | FK + CHECK against classifier kind via trigger | FR-003 |
| Identified instances need a serial number; batch members need a batch reference | CHECK constraints | FR-002 |
| Serial numbers are unique per model, not globally | Partial UNIQUE index | FR-002 |
| Work type deletion blocked when referenced | FK `ON DELETE RESTRICT` + friendly `409` | FR-009 |
| Template `component` scope needs `component_ref` | CHECK | FR-007 |
| Periodicity rules need a positive `period_days` | CHECK | FR-008 |
| Rule validity windows must not overlap for the same scope and kind | EXCLUDE constraint | FR-008, FR-010 |
| Parameter constraint shape must match its kind | CHECK per kind | FR-011 |
| Enum violations rejected; range violations flagged | Trigger + `evaluate_parameter_value` | FR-013 |
| Deferred/cancelled works need a reason | CHECK | FR-018 |
| Plan period end not before start; duplicate works suppressed within a plan | CHECK; suppression in the issue/generation procedure | FR-016 |
| Role assignment failing a constraint is refused | Trigger raising typed error → `409` | FR-023 |
| Issued plans never change when norms change | Snapshot columns, no normative joins | FR-010, SC-004 |

## Traceability to report stages

| Report stage | Data-model element | Deliverable |
|---|---|---|
| 1. Анализ исходных данных и ЛА | Conceptual families: tor_classifier, work_type, normative_rule, maintenance_plan | Analysis class models per source document |
| 3. Модель классов этапа проектирования | All entities with attributes and operations | Design class diagrams |
| 4. Модель хранения | 24 tables, enum types, constraints, triggers, procedures | ER diagram + metadata scripts |

## Notes

- `ltree` requires `CREATE EXTENSION ltree;` — declared in the first migration.
- `citext` for `app_user.email` requires `CREATE EXTENSION citext;`.
- Every migration states its rollback path (constitution, technology constraints).
- The three PL/pgSQL procedures — `evaluate_parameter_value`, the plan-issue materializer, and the
  role-assignment validator — are the procedures tested in stage 4/5 of the report (DR-009).
- Terminology consistency (FR-027) is not enforced in the schema; it is enforced by `docs/glossary.md`, which
  maps every table, column, and entity name to its ГОСТ 18322 term and is kept current with each migration.

# Feature Specification: ТОиР Management System and Explanatory Report

**Feature Branch**: `001-tor-management-system`

**Created**: 2026-11-26

**Status**: Draft

**Input**: User description: "Работа разделена на две части 1. отчет работы (пояснительная записка) и
2. разработка самого приложения. Отчет должен быть в файле 2378__МОПИС_задание_3.2.docx.
Рекомендации_по_выполнению задания 3_2.docx — рекомендации по выполнению задания 3.2. Все диаграммы,
аннотация и оформление самого задания. __задание_3.2.txt — requirements к заданию 3.2."

**Scope note**: This work delivers two coupled outputs from one design effort — (1) the application
itself, a configurable ТОиР (техническое обслуживание и ремонт) management system, and (2) the
explanatory report (пояснительная записка) that documents its analysis, design, storage model,
supporting procedures, and test results. The report is a graded deliverable in its own right, and its
diagrams are the source of truth for the application's structure. Neither output is complete without
the other.

## Clarifications

### Session 2026-11-26

- Q: Which section outline should the explanatory report follow, given that the assignment brief and the
  recommendations document prescribe different structures? → A: The assignment's four-stage «Содержание
  работы» table governs: Анализ исходных данных и ЛА; Разработка функциональных требований; Разработка
  модели классов этапа проектирования; Разработка модели хранения в среде СУБД — each stage producing its
  mandated result artifacts (analysis models per source document, use case diagrams, class diagrams with
  attributes and operations, ER diagrams and commented metadata scripts).

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Author the normative base of ТОиР (Priority: P1)

A ТОиР methodologist maintains the reference and normative foundation of the system: an open
classifier of maintenance objects (equipment models and articles), an open classifier of ТОиР work
types, and maintenance templates that describe, for a given equipment model or one of its components,
the ordered sequence of works and the resources each work requires.

**Why this priority**: Every other capability reads from this base. Without templates and work
classifiers there is nothing to plan, record, or control, so this is the minimum viable slice of the
system and also the foundation the report's normative-data diagrams describe.

**Independent Test**: Create a new equipment model, add a maintenance template with at least three
ordered works and their resources, then retrieve the template and verify the works appear in order
with their resources. Delivers value on its own as a normative handbook.

**Acceptance Scenarios**:

1. **Given** an empty classifier, **When** the methodologist adds an equipment model and an article
   beneath it, **Then** both are stored and retrievable, and the classification can be extended with a
   new subclass without altering existing entries.
2. **Given** an equipment model, **When** the methodologist creates a maintenance template and adds
   works in a chosen order, **Then** the template preserves that order and each work retains its
   declared resources.
3. **Given** a template attached to a model, **When** a template is also created for one of the model's
   components, **Then** both templates exist independently and are distinguishable by scope.
4. **Given** a work type still referenced by a template, **When** the methodologist attempts to delete
   it, **Then** the deletion is refused and the reference is reported.

---

### User Story 2 - Plan and account for ТОиР work (Priority: P2)

A ТОиР planner selects one equipment instance and a planning period, receives the set of applicable
maintenance works derived from the normative base, and then records what actually happened: execution
dates, performers, consumed resources, deviations from plan, and any unplanned repairs.

**Why this priority**: This is the operational payoff of the normative base and the reason the system
exists. It is also the capability the report's planning-and-accounting models must justify.

**Independent Test**: For a seeded instance with a normative template, generate a plan for a period,
record execution of one planned work with its actual resources, and verify plan-versus-actual is
visible. Delivers value as a maintenance schedule with a work log.

**Acceptance Scenarios**:

1. **Given** an equipment instance and a normative template, **When** the planner requests a plan for a
   period, **Then** every applicable work appears with its due date or interval and its required
   resources.
2. **Given** a generated plan, **When** the planner records execution of a work, **Then** the actual
   date, performers, and consumed resources are stored against that planned work.
3. **Given** a planned work, **When** it is deferred or cancelled, **Then** the deviation and its reason
   are recorded and the work is visibly distinguished from completed works.
4. **Given** an unplanned failure, **When** an authorized user schedules an emergency repair, **Then**
   it is added to the plan without altering the underlying normative template.
5. **Given** a plan already issued, **When** a normative rule changes afterwards, **Then** the issued
   plan's original due dates and work set remain unchanged.

---

### User Story 3 - Control object parameters and their constraints (Priority: P3)

A ТОиР engineer edits, for each ТОР subclass, the composition of monitored parameters, defines the
permitted value constraints for each parameter (ranges, enumerations, tolerances, with units), and
records measured values, diagnostic outcomes, and detected faults against an equipment instance.

**Why this priority**: Parameter control is what makes maintenance condition-based rather than purely
periodic, and the assignment explicitly requires the storage model to support constraints on parameter
values. It depends on the object classifier from Story 1.

**Independent Test**: Define two parameters for a subclass — one numeric with a range, one enumerable —
record an in-range and an out-of-range value, and verify only the out-of-range value is flagged.
Delivers value as a parameter control log.

**Acceptance Scenarios**:

1. **Given** an equipment subclass, **When** the engineer adds or removes monitored parameters,
   **Then** the resulting composition applies to that subclass and does not disturb other subclasses.
2. **Given** a numeric parameter with a declared range, **When** a value outside the range is recorded,
   **Then** the system flags it as out of tolerance at the moment of recording.
3. **Given** an enumerable parameter, **When** a value outside its permitted set is supplied, **Then**
   the value is rejected as invalid rather than stored.
4. **Given** a recorded fault from the fault classifier, **When** it is linked to an instance,
   **Then** the fault is visible alongside that instance's maintenance history.

---

### User Story 4 - Configure the organization model of ТОиР (Priority: P4)

An administrator configures how ТОиР is organized for this deployment: which roles exist for which
classes of work, equipment, or storage systems; which performers are eligible for each role; and which
role assignments are permitted — all through configuration data editable at run time.

**Why this priority**: The assignment requires the model to be adaptable to different organizational
arrangements. It is deliberately last among the system stories because a single default arrangement is
usable for demonstration, but the flexibility is a graded requirement.

**Independent Test**: Define a role with a constraint, assign an eligible performer successfully, then
attempt an assignment that violates the constraint and verify it is rejected. Delivers value as
governed role assignment.

**Acceptance Scenarios**:

1. **Given** a work class, **When** the administrator defines a role structure for it, **Then** the
   structure is stored as configuration data and applies without code changes.
2. **Given** a role with a constraint limiting who may hold it, **When** an ineligible performer is
   assigned, **Then** the assignment is refused with an explanation.
3. **Given** two different organization variants, **When** the configuration is switched, **Then** the
   system behaves according to the active variant's roles and constraints.

---

### User Story 5 - Produce the explanatory report (Priority: P5)

The authors assemble the graded explanatory report in the provided document template: annotation in
Russian and summary in English, analysis of source documents and analysis-stage class models, use case
diagrams with descriptions, design-stage class models, the ER storage model, metadata scripts, worked
ТОиР examples, SQL procedure test results, conclusions, and the list of sources.

**Why this priority**: The report is one of the two graded deliverables and the channel through which
all modelling work is judged. It is listed last only because its diagrams are produced together with the
system stories rather than after them.

**Independent Test**: Read the report and verify every mandated section exists, every figure is
numbered and referenced from the text, and each diagram has a description of its components.

**Acceptance Scenarios**:

1. **Given** the report template, **When** the authors complete it, **Then** the title page is preserved and
   the four work stages of the assignment's «Содержание работы» appear in order, each with its mandated
   result artifact.
2. **Given** an analysis-stage model, **When** it is included, **Then** it is accompanied by a
   description of its components and referenced by number from the body text.
3. **Given** the metadata scripts, **When** they are placed in the appendix, **Then** every script
   carries comments explaining its entities and constraints.
4. **Given** the completed report, **When** it is checked against the formatting rules, **Then** page
   size, margins, font, size, and minimum length all comply.

---

### Edge Cases

- An equipment instance exists only as an indistinguishable batch member (no serial or local number).
  How are planned works and parameter readings recorded when individual units cannot be told apart?
- A monitored parameter has no declared constraint. Is a value recorded without validation, and how is
  that absence surfaced so it is not mistaken for a passing check?
- A maintenance template is attached to a component while its parent model already has a template. Which
  works apply to the instance, and are they merged or shown as separate scopes?
- A normative rule is superseded after a plan was issued, or a plan period overlaps another plan for the
  same instance. Which rule set governs, and are duplicate works suppressed?
- A classifier entry is referenced by templates, plans, or recorded history. Deletion must not orphan
  that history, so what replaces deletion?
- A role has a constraint that no performer currently satisfies. Is the role left unassigned, and how is
  the resulting gap made visible before work is scheduled?
- An out-of-tolerance parameter reading arrives outside a scheduled maintenance window. Does it trigger
  an unplanned repair, and who is permitted to authorize it?
- An equipment instance is retired while works remain planned for it. What happens to those planned works?

## Requirements *(mandatory)*

### Functional Requirements

**Reference and object model**

- **FR-001**: System MUST maintain a single open classifier of ТОР objects covering equipment models and
  articles, extensible with new subclasses through data entry rather than redesign.
- **FR-002**: System MUST distinguish equipment instances that carry a unique identifier (serial or local
  number) from instances that exist only as indistinguishable members of a batch.
- **FR-003**: System MUST associate every instance with the model or article it belongs to.
- **FR-004**: Users MUST be able to edit, per ТОР subclass, the composition of monitored parameters
  without affecting other subclasses.

**Normative data and templates**

- **FR-005**: System MUST maintain an open classifier of ТОиР work types.
- **FR-006**: System MUST allow a maintenance template to be defined as an ordered sequence of works,
  each work carrying its required resources.
- **FR-007**: System MUST allow a template to be attached either to an equipment model or to one of its
  components, keeping the two scopes distinguishable.
- **FR-008**: System MUST allow rules and constraints that determine when a work applies, including
  periodicity, condition-triggered rules, and parameter-driven rules.
- **FR-009**: System MUST prevent deletion of classifier or normative entries that are referenced by
  templates, plans, or recorded history, and MUST offer deactivation instead.
- **FR-010**: System MUST preserve the normative state in force when a plan was issued, so later
  normative edits do not retroactively change issued plans.

**Parameters, control, and faults**

- **FR-011**: System MUST let a user declare permitted value constraints for each parameter, covering
  numeric ranges, enumerations, and tolerances, each with its unit of measure.
- **FR-012**: System MUST record measured parameter values against an instance together with the time of
  measurement and the source of the reading.
- **FR-013**: System MUST flag, at the moment of recording, any value that violates its declared
  constraint, and MUST reject any value outside a permitted enumeration.
- **FR-014**: System MUST record diagnostic outcomes and control results and present them in the
  instance's maintenance history.
- **FR-015**: System MUST maintain a classifier of faults and allow faults to be linked to instances and
  to works.

**Planning and accounting**

- **FR-016**: System MUST generate a maintenance plan for a chosen instance and period, listing every
  applicable work with its due date or interval and its required resources, derived from the normative
  base.
- **FR-017**: System MUST record work execution, capturing actual date, performers, and consumed
  resources against the corresponding planned work.
- **FR-018**: System MUST record deviations from plan (deferred, cancelled, or out-of-cycle work) with a
  reason, and MUST keep them visually distinct from completed work.
- **FR-019**: System MUST allow an authorized user to add an unplanned emergency repair to a plan
  without modifying the underlying normative template.
- **FR-020**: System MUST present planned versus actual effort and resources for a selected instance and
  period.

**Organization model**

- **FR-021**: System MUST allow role structures to be configured for classes of work, equipment, or
  storage systems as run-time configuration data.
- **FR-022**: System MUST allow constraints to be declared on who may hold a given role in a given scope.
- **FR-023**: System MUST reject any role assignment that violates a declared constraint, with an
  explanation of the violated constraint.
- **FR-024**: System MUST support switching between organization variants without code changes.

**Access, audit, and consistency**

- **FR-025**: System MUST restrict each function to authorized roles on a deny-by-default basis.
- **FR-026**: System MUST record an audit trail of changes to normative data, capturing actor, time, and
  before/after values.
- **FR-027**: System MUST use domain terminology consistently with ГОСТ 18322 across the interface, the
  stored data, and the report.

### Report Deliverable Requirements

These requirements govern the explanatory report. They are as binding as the functional requirements
because the report is independently graded.

- **DR-001**: The report MUST keep the provided title page and MUST include an annotation in Russian and a
  summary in English.
- **DR-002**: The report body MUST be organised as the four work stages of the assignment's «Содержание
  работы», in this exact order: (1) Анализ исходных данных и ЛА; (2) Разработка функциональных требований к
  проектируемой подсистеме; (3) Разработка модели классов этапа проектирования; (4) Разработка модели
  хранения в среде СУБД данных о ТОР. These stages MUST be framed by an introduction, a testing section, a
  conclusion, and a list of sources, with metadata scripts in a numbered appendix.
- **DR-003**: Stage 1 MUST deliver a substantive description of the source data and analysis-stage domain
  class models **for each sampled source document**, each as a numbered figure with a description of its
  components; the models MUST be groupable into the four families of ТОР objects, work structure, rules and
  constraints, and planning and accounting.
- **DR-004**: Stage 2 MUST deliver use case diagrams for the projected subsystem together with a description
  of the diagram components, covering configuration of the ТОиР model, maintenance of classifiers and
  reference data, formation of maintenance templates, editing of object parameters, and planning and
  accounting.
- **DR-005**: Stage 3 MUST deliver design-stage class diagrams carrying both attributes and operations,
  together with a description of the diagram components, covering at minimum technical requirements,
  normative data, work accounting, and role structures.
- **DR-006**: Stage 4 MUST deliver entity-relationship diagrams in Object-Relational (Metric) form together
  with a description of the diagram components, and the storage model MUST support constraints on parameter
  values.
- **DR-007**: The metadata scripts MUST be presented in a numbered appendix, and every script MUST carry
  comments identifying each table, column, and constraint it defines.
- **DR-008**: The report MUST include worked examples: one or two maintenance templates for one equipment
  model, one template for one or two of its components, the data needed for those examples, and, for one
  instance, a plan fragment and work-accounting records.
- **DR-009**: The report MUST include a testing section presenting the results of testing the SQL procedures
  that maintain normative data.
- **DR-010**: The report MUST comply with the formatting rules: A4 pages, left margin 30 mm, right margin
  15 mm, top and bottom margins 20 mm, Times New Roman 14 pt, and a length of at least 30 pages.
- **DR-011**: Every figure and table MUST be numbered and MUST be referenced from the body text; no
  orphan figures are permitted.

### Key Entities

- **ТОР object classifier**: A single open hierarchical classification of all maintenance objects, from
  broad classes down to equipment models and articles; extensible at run time.
- **Equipment model / article**: A type-level definition of a maintainable product that instances belong
  to and that maintenance templates attach to.
- **Equipment instance**: A specific physical unit, either uniquely identified or an indistinguishable
  batch member; carries maintenance history, parameter readings, and faults.
- **Work type**: An entry in the open classifier of ТОиР works; reusable across templates.
- **Maintenance template (route technology)**: An ordered sequence of works with required resources,
  attached to a model or a component; the normative basis for planning.
- **Rule / constraint**: A condition that determines applicability of work, including periodicity and
  parameter-driven triggers, and limits on permitted parameter values.
- **Parameter definition and reading**: The declared monitored parameter with its unit and permitted
  values, and the measured values against an instance with time and source.
- **Fault classification**: The catalogue of fault kinds, linkable to instances and works.
- **Maintenance plan**: The issued set of applicable works for an instance over a period, with due dates
  and required resources, frozen against subsequent normative edits.
- **Work accounting record**: The actual execution of a work — date, performers, consumed resources — and
  any recorded deviation with its reason.
- **Resource and consumption**: Declared required resources for a work and the actual quantities consumed.
- **Role structure, role constraint, role assignment**: The configurable organization model defining which
  roles exist for which scope, who may hold them, and who is actually assigned.
- **Organization variant**: A named configuration of the organization model that can be activated to suit a
  particular way of organizing ТОиР.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: A methodologist can author a maintenance template with at least five ordered works and
  their resources in under 10 minutes, and retrieve it unaltered afterwards.
- **SC-002**: A planner can obtain a period plan for one equipment instance in under 2 minutes, and the
  plan contains every work that the normative base deems applicable for that period.
- **SC-003**: A recorded parameter value violating its declared constraint is flagged 100% of the time,
  and a value outside a permitted enumeration is accepted 0% of the time.
- **SC-004**: After a normative rule is changed, previously issued plans remain unchanged in 100% of
  cases.
- **SC-005**: A role assignment violating a declared constraint is rejected 100% of the time, with the
  violated constraint named in the response.
- **SC-006**: A new equipment subclass, with its monitored parameters and constraints, can be added
  through configuration with zero code changes.
- **SC-007**: The report contains every mandated section, is at least 30 pages long, and has zero
  unreferenced figures and zero references to non-existent figures.
- **SC-008**: Every persistent entity in the design model maps to a stored table carrying comments, and
  every table maps back to a described entity — 100% traceability in both directions.
- **SC-009**: A reviewer who has not seen the project can walk from a functional requirement to the
  corresponding diagram, table, script, and screen, and complete that walk for 100% of functional
  requirements.

## Assumptions

- **Deployment scope**: One organization per deployment. Multi-tenant operation and cross-organization
  data sharing are out of scope.
- **Roles**: The default organization model provides an administrator/methodologist, a ТОиР engineer, a
  planner, and an executor. Role names are configuration, not code.
- **Language**: The interface and all report content are in Russian; the English summary is required only
  for the report annotation.
- **Terminology authority**: ГОСТ 18322 governs the meaning of maintenance, repair, and the
  maintenance-and-repair system; where the standard and local practice differ, the standard governs.
- **Data volume**: Educational-scale data — tens of equipment models, hundreds of instances, and a
  planning horizon of months rather than years.
- **Technology**: The implementation stack is mandated by the course brief and fixed by the project
  constitution. It is deliberately not restated here, so that these requirements stay outcome-focused and
  remain valid if a component is substituted by amendment.
- **Report generation**: The report is authored in the provided document template, preserving its title
  page and base formatting.
- **Diagram tooling**: UML diagrams are produced in a UML editor and the ER diagram in an
  object-relational notation, as recommended by the course guidance; the notation is the requirement, the
  tool is not.
- **Integration**: No external enterprise systems (ERP, CMMS, inventory) are integrated; all data is
  entered in the application or seeded from the worked examples.
- **Authentication**: Account-based sign-in with role assignment is assumed; single sign-on and external
  identity providers are out of scope.
- **Grading constraint**: The report's completeness and internal consistency are graded independently of
  the application's runtime completeness, but both must agree on structure and terminology.

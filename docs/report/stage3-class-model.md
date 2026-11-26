# Этап 3. Модель классов этапа проектирования

Модель построена по реализованному коду и схеме базы данных: классы соответствуют
ограниченным контекстам предметной области, атрибуты — столбцам таблиц, операции —
экспортируемым функциям доменного слоя. Файл сформирован скриптом
`scripts/build-stage3-class-model.mjs`.

## Объекты ТОР

Контекст: `src/domain/objects`.

### Классы-сущности

| Класс | Атрибуты |
|---|---|
| `tor_classifier` | id: bigint; parent_id: bigint; code: text; name: text; kind: classifier_kind; path: ltree; is_active: boolean |
| `equipment_instance` | id: bigint; classifier_id: bigint; identification_type: identification_type; serial_number: text; batch_ref: text; status: instance_status; commissioned_at: date; retired_at: date |

### Операции доменного слоя

| Операция | Модуль |
|---|---|
| `createClassifierAction(formData)` | `actions.ts` |
| `createClassifier(command)` | `service.ts` |
| `listClassifierChildren(parentId)` | `service.ts` |
| `listClassifierSubtree(id)` | `service.ts` |
| `listEquipmentModels()` | `service.ts` |
| `listInstances()` | `service.ts` |
| `updateClassifier(command)` | `service.ts` |
| `getInstanceSummary(id)` | `service.ts` |

## Нормативные данные ТОР

Контекст: `src/domain/normative`.

### Классы-сущности

| Класс | Атрибуты |
|---|---|
| `work_type` | id: bigint; parent_id: bigint; code: text; name: text; is_active: boolean |
| `maintenance_template` | id: bigint; target_kind: template_target_kind; classifier_id: bigint; component_ref: text; name: text; version: integer; status: template_status; valid_from: date; valid_to: date |
| `template_work` | id: bigint; template_id: bigint; work_type_id: bigint; seq: integer; interval_days: integer; duration_hours: numeric(6,2); note: text |
| `resource_type` | id: bigint; code: text; name: text; unit: text |
| `template_work_resource` | id: bigint; template_work_id: bigint; resource_type_id: bigint; quantity: numeric(12,3) |
| `normative_rule` | id: bigint; scope_kind: rule_scope_kind; scope_id: bigint; rule_kind: rule_kind; expression: text; period_days: integer; valid_from: date; valid_to: date; version: integer |

### Операции доменного слоя

| Операция | Модуль |
|---|---|
| `appendWorkAction(formData)` | `actions.ts` |
| `addResourceAction(formData)` | `actions.ts` |
| `createWorkType(command)` | `service.ts` |
| `listWorkTypes(includeInactive = false)` | `service.ts` |
| `deleteWorkType(command)` | `service.ts` |
| `deactivateWorkType(command)` | `service.ts` |
| `createTemplate(command)` | `service.ts` |
| `getTemplate(id)` | `service.ts` |
| `listTemplatesByModel(classifierId)` | `service.ts` |
| `listTemplateWorks(templateId)` | `service.ts` |
| `updateTemplate(command)` | `service.ts` |
| `appendTemplateWork(command)` | `service.ts` |
| `addTemplateWorkResource(command)` | `service.ts` |
| `listTemplateResources(templateId)` | `service.ts` |
| `listResourceTypes()` | `service.ts` |
| `listTemplateWorkOptions()` | `service.ts` |

## Параметры и контроль

Контекст: `src/domain/params`.

### Классы-сущности

| Класс | Атрибуты |
|---|---|
| `parameter_def` | id: bigint; classifier_id: bigint; code: text; name: text; unit: text; value_type: parameter_value_type; is_required: boolean |
| `parameter_constraint` | id: bigint; parameter_def_id: bigint; kind: constraint_kind; min_value: numeric(18,6); max_value: numeric(18,6); enum_values: text[]; tolerance: numeric(18,6); effective_from: date |
| `parameter_reading` | id: bigint; instance_id: bigint; parameter_def_id: bigint; value_num: numeric(18,6); value_text: text; value_bool: boolean; measured_at: timestamp with time zone; source: reading_source; in_tolerance: boolean; violation_reason: text |
| `fault_type` | id: bigint; code: text; name: text; is_active: boolean |
| `fault_record` | id: bigint; instance_id: bigint; fault_type_id: bigint; work_type_id: bigint; detected_at: timestamp with time zone; note: text |

### Операции доменного слоя

| Операция | Модуль |
|---|---|
| `createParameterAction(formData)` | `actions.ts` |
| `createParameterConstraintAction(formData)` | `actions.ts` |
| `listParameters()` | `service.ts` |
| `listRecentReadings(limit = 20)` | `service.ts` |
| `listDefinitions()` | `service.ts` |
| `createDefinition(input)` | `service.ts` |
| `listInstanceReadings(instanceId)` | `service.ts` |
| `createReading(input)` | `service.ts` |
| `listFaultTypeOptions()` | `service.ts` |
| `createFaultType(input)` | `service.ts` |
| `listInstanceFaults(instanceId)` | `service.ts` |
| `createFault(input)` | `service.ts` |
| `listConstraintsFor(parameterDefId)` | `service.ts` |
| `createParameterConstraint(input)` | `service.ts` |

## Планирование и учёт ТОР

Контекст: `src/domain/planning`.

### Классы-сущности

| Класс | Атрибуты |
|---|---|
| `maintenance_plan` | id: bigint; instance_id: bigint; period_start: date; period_end: date; state: plan_state; normative_snapshot: jsonb; issued_at: timestamp with time zone; issued_by: bigint |
| `plan_work` | id: bigint; plan_id: bigint; work_type_id: bigint; template_id: bigint; seq: integer; due_date: date; due_interval_days: integer; required_resources: jsonb; status: plan_work_status; deviation_reason: text; created_outside_template: boolean |
| `work_execution` | id: bigint; plan_work_id: bigint; executed_at: timestamp with time zone; performed_by: bigint; note: text |
| `resource_consumption` | id: bigint; work_execution_id: bigint; resource_type_id: bigint; quantity: numeric(12,3) |

### Операции доменного слоя

| Операция | Модуль |
|---|---|
| `generatePlanAction(formData)` | `actions.ts` |
| `recordExecutionAction(formData)` | `actions.ts` |
| `createPlan(command)` | `service.ts` |
| `getPlan(id)` | `service.ts` |
| `listPlansByInstance(instanceId)` | `service.ts` |
| `listPlanWorks(planId)` | `service.ts` |
| `issuePlan(actorId, planId)` | `service.ts` |
| `closePlan(actorId, planId)` | `service.ts` |
| `updatePlanWork(command)` | `service.ts` |
| `addEmergencyWork(command)` | `service.ts` |
| `listOpenWorkOptions()` | `service.ts` |
| `recordExecution(command)` | `service.ts` |
| `getPlanDetail(planId)` | `service.ts` |
| `listPlanWorksBatch(planIds)` | `service.ts` |

## Организация ТОР

Контекст: `src/domain/org`.

### Классы-сущности

| Класс | Атрибуты |
|---|---|
| `role` | id: bigint; code: text; name: text; is_active: boolean |
| `role_assignment` | id: bigint; role_id: bigint; user_id: bigint; scope_kind: org_scope_kind; scope_id: bigint; valid_from: date; valid_to: date |

### Операции доменного слоя

| Операция | Модуль |
|---|---|
| `createConstraintAction(formData)` | `actions.ts` |
| `deleteConstraintAction(formData)` | `actions.ts` |
| `assignRoleAction(formData)` | `actions.ts` |
| `listRolesWithHolders()` | `service.ts` |
| `listConstraints()` | `service.ts` |
| `createConstraint(input)` | `service.ts` |
| `deleteConstraint(id)` | `service.ts` |
| `listAssignments()` | `service.ts` |
| `createAssignment(input)` | `service.ts` |
| `listOrgVariants()` | `service.ts` |
| `listActiveUsers()` | `service.ts` |

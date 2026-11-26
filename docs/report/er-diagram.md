# Этап 4. Модель хранения — диаграмма «сущность–связь»

Сущностей: 24, связей: 30.
Диаграмма сформирована скриптом `scripts/build-er-diagram.mjs` из живой схемы БД.

## Mermaid

```mermaid
erDiagram
  app_user {
    bigint id PK
    USER-DEFINED email
    text password_hash
    text display_name
    boolean is_active
    timestamp_with_time_zone created_at
  }
  audit_log {
    bigint id PK
    text entity
    bigint entity_id
    USER-DEFINED action
    bigint actor_id
    timestamp_with_time_zone changed_at
    jsonb before
    jsonb after
  }
  equipment_instance {
    bigint id PK
    bigint classifier_id
    USER-DEFINED identification_type
    text serial_number
    text batch_ref
    USER-DEFINED status
    date commissioned_at
    date retired_at
  }
  fault_record {
    bigint id PK
    bigint instance_id
    bigint fault_type_id
    bigint work_type_id
    timestamp_with_time_zone detected_at
    text note
  }
  fault_type {
    bigint id PK
    text code
    text name
    boolean is_active
  }
  maintenance_plan {
    bigint id PK
    bigint instance_id
    date period_start
    date period_end
    USER-DEFINED state
    jsonb normative_snapshot
    timestamp_with_time_zone issued_at
    bigint issued_by
  }
  maintenance_template {
    bigint id PK
    USER-DEFINED target_kind
    bigint classifier_id
    text component_ref
    text name
    integer version
    USER-DEFINED status
    date valid_from
    date valid_to
  }
  normative_rule {
    bigint id PK
    USER-DEFINED scope_kind
    bigint scope_id
    USER-DEFINED rule_kind
    text expression
    integer period_days
    date valid_from
    date valid_to
    integer version
  }
  org_variant {
    bigint id PK
    text code
    text name
    boolean is_active
  }
  org_variant_role {
    bigint id PK
    bigint org_variant_id
    bigint role_id
  }
  parameter_constraint {
    bigint id PK
    bigint parameter_def_id
    USER-DEFINED kind
    numeric min_value
    numeric max_value
    ARRAY enum_values
    numeric tolerance
    date effective_from
  }
  parameter_def {
    bigint id PK
    bigint classifier_id
    text code
    text name
    text unit
    USER-DEFINED value_type
    boolean is_required
  }
  parameter_reading {
    bigint id PK
    bigint instance_id
    bigint parameter_def_id
    numeric value_num
    text value_text
    boolean value_bool
    timestamp_with_time_zone measured_at
    USER-DEFINED source
    boolean in_tolerance
    text violation_reason
  }
  plan_work {
    bigint id PK
    bigint plan_id
    bigint work_type_id
    bigint template_id
    integer seq
    date due_date
    integer due_interval_days
    jsonb required_resources
    USER-DEFINED status
    text deviation_reason
    boolean created_outside_template
  }
  resource_consumption {
    bigint id PK
    bigint work_execution_id
    bigint resource_type_id
    numeric quantity
  }
  resource_type {
    bigint id PK
    text code
    text name
    text unit
  }
  role {
    bigint id PK
    text code
    text name
    boolean is_active
  }
  role_assignment {
    bigint id PK
    bigint role_id
    bigint user_id
    USER-DEFINED scope_kind
    bigint scope_id
    date valid_from
    date valid_to
  }
  role_constraint {
    bigint id PK
    bigint role_id
    USER-DEFINED scope_kind
    bigint scope_id
    text expression
  }
  template_work {
    bigint id PK
    bigint template_id
    bigint work_type_id
    integer seq
    integer interval_days
    numeric duration_hours
    text note
  }
  template_work_resource {
    bigint id PK
    bigint template_work_id
    bigint resource_type_id
    numeric quantity
  }
  tor_classifier {
    bigint id PK
    bigint parent_id
    text code
    text name
    USER-DEFINED kind
    USER-DEFINED path
    boolean is_active
  }
  work_execution {
    bigint id PK
    bigint plan_work_id
    timestamp_with_time_zone executed_at
    bigint performed_by
    text note
  }
  work_type {
    bigint id PK
    bigint parent_id
    text code
    text name
    boolean is_active
  }
  app_user ||--o{ audit_log : "actor_id"
  tor_classifier ||--o{ equipment_instance : "classifier_id"
  fault_type ||--o{ fault_record : "fault_type_id"
  equipment_instance ||--o{ fault_record : "instance_id"
  work_type ||--o{ fault_record : "work_type_id"
  equipment_instance ||--o{ maintenance_plan : "instance_id"
  app_user ||--o{ maintenance_plan : "issued_by"
  tor_classifier ||--o{ maintenance_template : "classifier_id"
  org_variant ||--o{ org_variant_role : "org_variant_id"
  role ||--o{ org_variant_role : "role_id"
  parameter_def ||--o{ parameter_constraint : "parameter_def_id"
  tor_classifier ||--o{ parameter_def : "classifier_id"
  equipment_instance ||--o{ parameter_reading : "instance_id"
  parameter_def ||--o{ parameter_reading : "parameter_def_id"
  maintenance_plan ||--o{ plan_work : "plan_id"
  maintenance_template ||--o{ plan_work : "template_id"
  work_type ||--o{ plan_work : "work_type_id"
  resource_type ||--o{ resource_consumption : "resource_type_id"
  work_execution ||--o{ resource_consumption : "work_execution_id"
  role ||--o{ role_assignment : "role_id"
  app_user ||--o{ role_assignment : "user_id"
  role ||--o{ role_constraint : "role_id"
  maintenance_template ||--o{ template_work : "template_id"
  work_type ||--o{ template_work : "work_type_id"
  resource_type ||--o{ template_work_resource : "resource_type_id"
  template_work ||--o{ template_work_resource : "template_work_id"
  tor_classifier ||--o{ tor_classifier : "parent_id"
  app_user ||--o{ work_execution : "performed_by"
  plan_work ||--o{ work_execution : "plan_work_id"
  work_type ||--o{ work_type : "parent_id"
```

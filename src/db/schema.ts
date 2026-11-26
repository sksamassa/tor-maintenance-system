import type { ColumnType, Generated } from "kysely";

/**
 * Kysely table types for the ТОиР schema.
 *
 * One interface per table in specs/001-tor-management-system/data-model.md, and one
 * union type per PostgreSQL enum. Column nullability mirrors the DDL exactly; the
 * database is the authority on constraints, these types only prevent obvious
 * mistakes at compile time.
 *
 * Identifier note: PostgreSQL `bigint`/`int8` is parsed as `number` by the driver
 * (see src/db/client.ts). Values stay well below Number.MAX_SAFE_INTEGER at this
 * system's scale.
 */

/** `timestamptz`: readable as Date, writable as Date or ISO string, defaults to now(). */
type Timestamp = ColumnType<Date, Date | string | undefined, Date | string>;

/** `date`: readable as string (YYYY-MM-DD), writable as string. */
type DateOnly = ColumnType<string, string | Date, string | Date>;

/** `numeric`: parsed as number at this system's precision. */
type Numeric = ColumnType<number, number | string, number | string>;

export type ClassifierKind = "class" | "group" | "model" | "article";
export type IdentificationType = "identified" | "batch_member" | "batch_lot";
export type InstanceStatus = "active" | "retired";
export type TemplateTargetKind = "model" | "component";
export type TemplateStatus = "draft" | "active" | "retired";
export type RuleScopeKind = "template" | "model";
export type RuleKind = "periodicity" | "condition" | "parameter_trigger";
export type ParameterValueType = "numeric" | "enum" | "boolean";
export type ReadingSource = "manual" | "sensor" | "imported";
export type ConstraintKind = "range" | "enum_set" | "tolerance";
export type PlanState = "draft" | "issued" | "closed";
export type PlanWorkStatus = "planned" | "done" | "deferred" | "cancelled" | "emergency";
export type OrgScopeKind = "work_class" | "equipment" | "storage_system";
export type AuditAction = "insert" | "update" | "deactivate";

export interface AppUserTable {
  id: Generated<number>;
  email: string;
  password_hash: string;
  display_name: string;
  is_active: Generated<boolean>;
  created_at: Generated<Timestamp>;
}

export interface AuditLogTable {
  id: Generated<number>;
  entity: string;
  entity_id: number;
  action: AuditAction;
  actor_id: number;
  changed_at: Generated<Timestamp>;
  before: unknown | null;
  after: unknown | null;
}

export interface TorClassifierTable {
  id: Generated<number>;
  parent_id: number | null;
  code: string;
  name: string;
  kind: ClassifierKind;
  /** Derived from the parent path by trigger; never written by the application. */
  path: ColumnType<string, string | undefined, string>;
  is_active: Generated<boolean>;
}

export interface EquipmentInstanceTable {
  id: Generated<number>;
  classifier_id: number;
  identification_type: IdentificationType;
  serial_number: string | null;
  batch_ref: string | null;
  status: Generated<InstanceStatus>;
  commissioned_at: DateOnly | null;
  retired_at: DateOnly | null;
}

export interface WorkTypeTable {
  id: Generated<number>;
  parent_id: number | null;
  code: string;
  name: string;
  is_active: Generated<boolean>;
}

export interface MaintenanceTemplateTable {
  id: Generated<number>;
  target_kind: TemplateTargetKind;
  classifier_id: number;
  component_ref: string | null;
  name: string;
  version: Generated<number>;
  status: Generated<TemplateStatus>;
  valid_from: DateOnly;
  valid_to: DateOnly | null;
}

export interface TemplateWorkTable {
  id: Generated<number>;
  template_id: number;
  work_type_id: number;
  seq: number;
  interval_days: number | null;
  duration_hours: Numeric | null;
  note: string | null;
}

export interface ResourceTypeTable {
  id: Generated<number>;
  code: string;
  name: string;
  unit: string;
}

export interface TemplateWorkResourceTable {
  id: Generated<number>;
  template_work_id: number;
  resource_type_id: number;
  quantity: Numeric;
}

export interface NormativeRuleTable {
  id: Generated<number>;
  scope_kind: RuleScopeKind;
  scope_id: number;
  rule_kind: RuleKind;
  /** Opaque DSL string, parsed and validated by the rule evaluator. */
  expression: string;
  period_days: number | null;
  valid_from: DateOnly;
  valid_to: DateOnly | null;
  version: Generated<number>;
}

export interface ParameterDefTable {
  id: Generated<number>;
  classifier_id: number;
  code: string;
  name: string;
  unit: string | null;
  value_type: ParameterValueType;
  is_required: Generated<boolean>;
}

export interface ParameterConstraintTable {
  id: Generated<number>;
  parameter_def_id: number;
  kind: ConstraintKind;
  min_value: Numeric | null;
  max_value: Numeric | null;
  enum_values: string[] | null;
  tolerance: Numeric | null;
  effective_from: Generated<DateOnly>;
}

export interface ParameterReadingTable {
  id: Generated<number>;
  instance_id: number;
  parameter_def_id: number;
  value_num: Numeric | null;
  value_text: string | null;
  value_bool: boolean | null;
  measured_at: Timestamp;
  source: ReadingSource;
  in_tolerance: Generated<boolean>;
  violation_reason: string | null;
}

export interface FaultTypeTable {
  id: Generated<number>;
  code: string;
  name: string;
  is_active: Generated<boolean>;
}

export interface FaultRecordTable {
  id: Generated<number>;
  instance_id: number;
  fault_type_id: number;
  work_type_id: number | null;
  detected_at: Timestamp;
  note: string | null;
}

export interface MaintenancePlanTable {
  id: Generated<number>;
  instance_id: number;
  period_start: DateOnly;
  period_end: DateOnly;
  state: Generated<PlanState>;
  normative_snapshot: unknown | null;
  issued_at: Timestamp | null;
  issued_by: number | null;
}

export interface PlanWorkTable {
  id: Generated<number>;
  plan_id: number;
  work_type_id: number;
  template_id: number | null;
  seq: number;
  due_date: DateOnly | null;
  due_interval_days: number | null;
  required_resources: Generated<unknown>;
  status: Generated<PlanWorkStatus>;
  deviation_reason: string | null;
  created_outside_template: Generated<boolean>;
}

export interface WorkExecutionTable {
  id: Generated<number>;
  plan_work_id: number;
  executed_at: Timestamp;
  performed_by: number;
  note: string | null;
}

export interface ResourceConsumptionTable {
  id: Generated<number>;
  work_execution_id: number;
  resource_type_id: number;
  quantity: Numeric;
}

export interface RoleTable {
  id: Generated<number>;
  code: string;
  name: string;
  is_active: Generated<boolean>;
}

export interface RoleConstraintTable {
  id: Generated<number>;
  role_id: number;
  scope_kind: OrgScopeKind;
  scope_id: number | null;
  /** Opaque DSL string, parsed and validated by the assignment validator. */
  expression: string;
}

export interface RoleAssignmentTable {
  id: Generated<number>;
  role_id: number;
  user_id: number;
  scope_kind: OrgScopeKind;
  scope_id: number | null;
  valid_from: DateOnly;
  valid_to: DateOnly | null;
}

export interface OrgVariantTable {
  id: Generated<number>;
  code: string;
  name: string;
  is_active: Generated<boolean>;
}

export interface OrgVariantRoleTable {
  org_variant_id: number;
  role_id: number;
}

export interface Database {
  app_user: AppUserTable;
  audit_log: AuditLogTable;
  tor_classifier: TorClassifierTable;
  equipment_instance: EquipmentInstanceTable;
  work_type: WorkTypeTable;
  maintenance_template: MaintenanceTemplateTable;
  template_work: TemplateWorkTable;
  resource_type: ResourceTypeTable;
  template_work_resource: TemplateWorkResourceTable;
  normative_rule: NormativeRuleTable;
  parameter_def: ParameterDefTable;
  parameter_constraint: ParameterConstraintTable;
  parameter_reading: ParameterReadingTable;
  fault_type: FaultTypeTable;
  fault_record: FaultRecordTable;
  maintenance_plan: MaintenancePlanTable;
  plan_work: PlanWorkTable;
  work_execution: WorkExecutionTable;
  resource_consumption: ResourceConsumptionTable;
  role: RoleTable;
  role_constraint: RoleConstraintTable;
  role_assignment: RoleAssignmentTable;
  org_variant: OrgVariantTable;
  org_variant_role: OrgVariantRoleTable;
}

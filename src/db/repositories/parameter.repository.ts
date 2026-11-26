import type { ParameterValueType, ReadingSource } from "@/db/schema";
import type { Executor } from "@/db/repositories/executor";

/**
 * Parameter control repository: definitions, readings, fault types and faults.
 *
 * Readings are never updated. `in_tolerance` and `violation_reason` are computed by the
 * `evaluate_parameter_reading` trigger on insert, so this layer writes the measurement and
 * reads back the verdict rather than deciding it — the rule belongs to the database, which
 * means a direct SQL session cannot bypass it either.
 */

export interface ParameterDefRow {
  id: number;
  classifier_id: number;
  code: string;
  name: string;
  unit: string | null;
  value_type: ParameterValueType;
  is_required: boolean;
}

export interface ParameterReadingRow {
  id: number;
  instance_id: number;
  parameter_def_id: number;
  value_num: number | null;
  value_text: string | null;
  value_bool: boolean | null;
  measured_at: Date;
  source: ReadingSource;
  in_tolerance: boolean;
  violation_reason: string | null;
}

export interface FaultTypeRow {
  id: number;
  code: string;
  name: string;
  is_active: boolean;
}

export interface FaultRecordRow {
  id: number;
  instance_id: number;
  fault_type_id: number;
  detected_at: Date;
  note: string | null;
}

export async function listParameterDefs(db: Executor): Promise<ParameterDefRow[]> {
  return db
    .selectFrom("parameter_def")
    .select(["id", "classifier_id", "code", "name", "unit", "value_type", "is_required"])
    .orderBy("classifier_id", "asc")
    .orderBy("code", "asc")
    .execute();
}

export async function insertParameterDef(
  db: Executor,
  input: {
    classifierId: number;
    code: string;
    name: string;
    unit: string | null;
    valueType: ParameterValueType;
    isRequired: boolean;
  },
): Promise<ParameterDefRow> {
  return db
    .insertInto("parameter_def")
    .values({
      classifier_id: input.classifierId,
      code: input.code,
      name: input.name,
      unit: input.unit,
      value_type: input.valueType,
      is_required: input.isRequired,
    })
    .returning(["id", "classifier_id", "code", "name", "unit", "value_type", "is_required"])
    .executeTakeFirstOrThrow();
}

export async function listReadings(
  db: Executor,
  instanceId: number,
): Promise<ParameterReadingRow[]> {
  return db
    .selectFrom("parameter_reading")
    .select([
      "id",
      "instance_id",
      "parameter_def_id",
      "value_num",
      "value_text",
      "value_bool",
      "measured_at",
      "source",
      "in_tolerance",
      "violation_reason",
    ])
    .where("instance_id", "=", instanceId)
    .orderBy("measured_at", "desc")
    .execute();
}

export async function insertReading(
  db: Executor,
  input: {
    instanceId: number;
    parameterDefId: number;
    valueNum: number | null;
    valueText: string | null;
    valueBool: boolean | null;
    measuredAt: string;
    source: ReadingSource;
  },
): Promise<ParameterReadingRow> {
  return db
    .insertInto("parameter_reading")
    .values({
      instance_id: input.instanceId,
      parameter_def_id: input.parameterDefId,
      value_num: input.valueNum,
      value_text: input.valueText,
      value_bool: input.valueBool,
      measured_at: new Date(input.measuredAt),
      source: input.source,
    })
    .returning([
      "id",
      "instance_id",
      "parameter_def_id",
      "value_num",
      "value_text",
      "value_bool",
      "measured_at",
      "source",
      "in_tolerance",
      "violation_reason",
    ])
    .executeTakeFirstOrThrow();
}

export async function listFaultTypes(db: Executor): Promise<FaultTypeRow[]> {
  return db
    .selectFrom("fault_type")
    .select(["id", "code", "name", "is_active"])
    .orderBy("code", "asc")
    .execute();
}

export async function insertFaultType(
  db: Executor,
  input: { code: string; name: string },
): Promise<FaultTypeRow> {
  return db
    .insertInto("fault_type")
    .values({ code: input.code, name: input.name })
    .returning(["id", "code", "name", "is_active"])
    .executeTakeFirstOrThrow();
}

export async function listFaults(db: Executor, instanceId: number): Promise<FaultRecordRow[]> {
  return db
    .selectFrom("fault_record")
    .select(["id", "instance_id", "fault_type_id", "detected_at", "note"])
    .where("instance_id", "=", instanceId)
    .orderBy("detected_at", "desc")
    .execute();
}

export async function insertFault(
  db: Executor,
  input: {
    instanceId: number;
    faultTypeId: number;
    detectedAt: string;
    note: string | null;
    workTypeId: number | null;
  },
): Promise<FaultRecordRow> {
  return db
    .insertInto("fault_record")
    .values({
      instance_id: input.instanceId,
      fault_type_id: input.faultTypeId,
      detected_at: new Date(input.detectedAt),
      note: input.note,
      ...(input.workTypeId === null ? {} : { work_type_id: input.workTypeId }),
    })
    .returning(["id", "instance_id", "fault_type_id", "detected_at", "note"])
    .executeTakeFirstOrThrow();
}
export interface ParameterConstraintRow {
  id: number;
  parameter_def_id: number;
  kind: string;
  min_value: number | null;
  max_value: number | null;
  enum_values: string[] | null;
  tolerance: number | null;
}

/** Constraints of one parameter definition. */
export async function listConstraintsByDef(
  db: Executor,
  parameterDefId: number,
): Promise<ParameterConstraintRow[]> {
  return db
    .selectFrom("parameter_constraint")
    .select(["id", "parameter_def_id", "kind", "min_value", "max_value", "enum_values", "tolerance"])
    .where("parameter_def_id", "=", parameterDefId)
    .orderBy("id", "asc")
    .execute();
}

export async function insertConstraint(
  db: Executor,
  input: {
    parameterDefId: number;
    kind: "range" | "enum_set" | "tolerance";
    minValue: number | null;
    maxValue: number | null;
    enumValues: string[] | null;
    tolerance: number | null;
  },
): Promise<ParameterConstraintRow> {
  return db
    .insertInto("parameter_constraint")
    .values({
      parameter_def_id: input.parameterDefId,
      kind: input.kind,
      min_value: input.minValue,
      max_value: input.maxValue,
      enum_values: input.enumValues,
      tolerance: input.tolerance,
    })
    .returning(["id", "parameter_def_id", "kind", "min_value", "max_value", "enum_values", "tolerance"])
    .executeTakeFirstOrThrow();
}

import { getDb } from "@/db/client";
import * as repo from "@/db/repositories/parameter.repository";
import type {
  CreateFaultInput,
  CreateFaultTypeInput,
  CreateParameterDefInput,
  CreateReadingInput,
  CreateParameterConstraintInput,
} from "@/domain/params/schemas";
import { ValidationError } from "@/shared/errors";

/**
 * Parameter control (bounded context `params`).
 *
 * Read model for the parameters screen. The enforcement itself lives in the database
 * (`evaluate_parameter_reading`), which flags range violations and refuses values
 * outside an enumeration.
 */

export interface ConstraintSummary {
  id: number;
  kind: string;
  minValue: number | null;
  maxValue: number | null;
  enumValues: string[] | null;
}

export interface ParameterSummary {
  id: number;
  code: string;
  name: string;
  unit: string | null;
  valueType: string;
  isRequired: boolean;
  constraints: ConstraintSummary[];
}

/** Parameters of every model, with their declared constraints. */
export async function listParameters(): Promise<ParameterSummary[]> {
  const [defs, constraints] = await Promise.all([
    getDb()
      .selectFrom("parameter_def")
      .innerJoin("tor_classifier", "tor_classifier.id", "parameter_def.classifier_id")
      .select([
        "parameter_def.id",
        "parameter_def.code",
        "parameter_def.name",
        "parameter_def.unit",
        "parameter_def.value_type",
        "parameter_def.is_required",
        "tor_classifier.name as model_name",
      ])
      .orderBy("tor_classifier.name", "asc")
      .orderBy("parameter_def.code", "asc")
      .execute(),
    getDb()
      .selectFrom("parameter_constraint")
      .select(["id", "parameter_def_id", "kind", "min_value", "max_value", "enum_values"])
      .execute(),
  ]);

  return defs.map((def) => ({
    id: def.id,
    code: def.code,
    name: `${def.name} (${def.model_name})`,
    unit: def.unit,
    valueType: def.value_type,
    isRequired: def.is_required,
    constraints: constraints
      .filter((constraint) => constraint.parameter_def_id === def.id)
      .map((constraint) => ({
        id: constraint.id,
        kind: constraint.kind,
        minValue: constraint.min_value,
        maxValue: constraint.max_value,
        enumValues: constraint.enum_values,
      })),
  }));
}

/** Recent readings, newest first, with their tolerance verdict. */
export async function listRecentReadings(limit = 20) {
  return getDb()
    .selectFrom("parameter_reading")
    .innerJoin("parameter_def", "parameter_def.id", "parameter_reading.parameter_def_id")
    .select([
      "parameter_reading.id",
      "parameter_reading.value_num",
      "parameter_reading.value_text",
      "parameter_reading.measured_at",
      "parameter_reading.in_tolerance",
      "parameter_reading.violation_reason",
      "parameter_def.name as parameter_name",
      "parameter_def.unit as unit",
    ])
    .orderBy("parameter_reading.measured_at", "desc")
    .limit(limit)
    .execute();
}
/** Parameter definitions, for the reference screen and the API. */
export async function listDefinitions() {
  return repo.listParameterDefs(getDb());
}

/** Declare a new parameter of a classifier. */
export async function createDefinition(input: CreateParameterDefInput) {
  return repo.insertParameterDef(getDb(), input);
}

/** Readings of one instance, newest first, with the database's tolerance verdict. */
export async function listInstanceReadings(instanceId: number) {
  return repo.listReadings(getDb(), instanceId);
}

/**
 * Record a measurement.
 *
 * The verdict is not decided here: the trigger stores `in_tolerance` and the reason, and
 * this function returns them. A value outside an enumeration is refused by the database,
 * which arrives as a validation error rather than a crash.
 */
export async function createReading(input: CreateReadingInput) {
  try {
    return await repo.insertReading(getDb(), {
      instanceId: input.instanceId,
      parameterDefId: input.parameterDefId,
      valueNum: input.valueNum,
      valueText: input.valueText,
      valueBool: input.valueBool,
      measuredAt: input.measuredAt ?? new Date().toISOString(),
      source: input.source,
    });
  } catch (error) {
    throw mapParamsError(error);
  }
}

/** Fault types available for recording. */
export async function listFaultTypeOptions() {
  return repo.listFaultTypes(getDb());
}

/** Declare a fault type. */
export async function createFaultType(input: CreateFaultTypeInput) {
  try {
    return await repo.insertFaultType(getDb(), input);
  } catch (error) {
    throw mapParamsError(error);
  }
}

/** Faults recorded for one instance. */
export async function listInstanceFaults(instanceId: number) {
  return repo.listFaults(getDb(), instanceId);
}

/** Record an observed fault. */
export async function createFault(input: CreateFaultInput) {
  try {
    return await repo.insertFault(getDb(), {
      instanceId: input.instanceId,
      faultTypeId: input.faultTypeId,
      detectedAt: input.detectedAt ?? new Date().toISOString(),
      note: input.note,
      workTypeId: input.workTypeId,
    });
  } catch (error) {
    throw mapParamsError(error);
  }
}

/**
 * Map a database refusal to something a client can act on.
 *
 * The trigger raises with the parameter and the violated rule, which is exactly what the
 * caller needs, so the message is passed through when it is ours.
 */
function mapParamsError(error: unknown): Error {
  if (!(error instanceof Error)) {
    return new ValidationError("Операция отклонена базой данных");
  }
  if (/допустим|нарушает|ограничен|violates check constraint|invalid input value for enum/u.test(error.message)) {
    return new ValidationError(error.message);
  }
  if (/uq_parameter_def_code/u.test(error.message)) {
    return new ValidationError("Параметр с таким кодом уже задан для этого класса");
  }
  if (/uq_fault_type_code/u.test(error.message)) {
    return new ValidationError("Вид неисправности с таким кодом уже существует");
  }
  return error;
}
/** Constraints declared for one parameter. */
export async function listConstraintsFor(parameterDefId: number) {
  return repo.listConstraintsByDef(getDb(), parameterDefId);
}

/**
 * Declare a constraint on a parameter.
 *
 * The trigger reads these rows when a measurement is inserted, so a constraint added here
 * takes effect immediately for every subsequent reading: no redeploy, no cache to clear.
 */
export async function createParameterConstraint(input: CreateParameterConstraintInput) {
  try {
    return await repo.insertConstraint(getDb(), {
      parameterDefId: input.parameterDefId,
      kind: input.kind,
      minValue: input.minValue,
      maxValue: input.maxValue,
      enumValues: input.enumValues,
      tolerance: input.toleranceValue,
    });
  } catch (error) {
    throw mapParamsError(error);
  }
}

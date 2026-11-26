import { getDb } from "@/db/client";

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

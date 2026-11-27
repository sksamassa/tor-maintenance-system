import { z } from "zod";

/**
 * Validation for parameter control and fault accounting.
 *
 * A reading carries exactly one value. The database enforces that with a check constraint;
 * repeating it here turns a 500 into a clear 400 for the caller, and keeps the two layers
 * consistent rather than letting one accept what the other refuses.
 */

export const valueTypeSchema = z.enum(["numeric", "enum", "boolean"]);

const createParameterDefSchemaBase = z.object({
  classifierId: z.coerce.number().int().positive(),
  code: z.string().trim().min(1).max(40),
  name: z.string().trim().min(1).max(200),
  unit: z.string().trim().max(20).nullable().default(null),
  valueType: valueTypeSchema,
  isRequired: z.boolean().default(false),
});

export const createReadingSchema = z
  .object({
    instanceId: z.coerce.number().int().positive().describe("Экземпляр изделия"),
    parameterDefId: z.coerce.number().int().positive().describe("Контролируемый параметр"),
    valueNum: z.coerce
      .number()
      .finite()
      .nullable()
      .default(null)
      .describe("Числовое значение; заполняется для параметров типа numeric"),
    valueText: z
      .string()
      .trim()
      .max(200)
      .nullable()
      .default(null)
      .describe("Текстовое значение; заполняется для параметров типа enum"),
    valueBool: z
      .boolean()
      .nullable()
      .default(null)
      .describe("Логическое значение; заполняется для параметров типа boolean"),
    measuredAt: z.iso
      .datetime({ offset: true })
      .or(z.iso.date())
      .optional()
      .describe("Момент измерения; при отсутствии принимается текущий"),
    source: z
      .enum(["manual", "sensor", "imported"])
      .default("manual")
      .describe("Источник измерения: ручной ввод, датчик или импорт"),
  })
  .refine(
    (value) =>
      [value.valueNum, value.valueText, value.valueBool].filter((item) => item !== null).length === 1,
    { message: "Измерение содержит ровно одно значение: число, текст или логическое" },
  );

export const createFaultTypeSchema = z.object({
  code: z.string().trim().min(1).max(40),
  name: z.string().trim().min(1).max(200),
});

export const createFaultSchema = z.object({
  instanceId: z.coerce.number().int().positive(),
  faultTypeId: z.coerce.number().int().positive(),
  detectedAt: z.iso.datetime({ offset: true }).or(z.iso.date()).optional(),
  note: z.string().trim().max(500).nullable().default(null),
  workTypeId: z.coerce.number().int().positive().nullable().default(null),
});

export type CreateParameterDefInput = z.infer<typeof createParameterDefSchema>;
export type CreateReadingInput = z.infer<typeof createReadingSchema>;
export type CreateFaultTypeInput = z.infer<typeof createFaultTypeSchema>;
export type CreateFaultInput = z.infer<typeof createFaultSchema>;
export const constraintKindSchema = z.enum(["range", "enum_set", "tolerance"]);

/**
 * A constraint's shape follows its kind: a range needs bounds, an enumeration needs values.
 * The database enforces the same rule; checking here turns a 500 into a clear 400.
 */
export const createParameterConstraintSchema = z
  .object({
    parameterDefId: z.coerce.number().int().positive(),
    kind: constraintKindSchema,
    minValue: z.coerce.number().finite().nullable().default(null),
    maxValue: z.coerce.number().finite().nullable().default(null),
    enumValues: z.array(z.string().trim().min(1)).nullable().default(null),
    toleranceValue: z.coerce.number().positive().nullable().default(null),
  })
  .refine(
    (value) => value.kind !== "range" || (value.minValue !== null && value.maxValue !== null),
    { message: "Для диапазона нужны обе границы" },
  )
  .refine((value) => value.kind !== "tolerance" || value.toleranceValue !== null, {
    message: "Для допуска нужно положительное значение" }
  )
  .refine((value) => value.kind !== "enum_set" || (value.enumValues?.length ?? 0) > 0, {
    message: "Для перечня нужен хотя бы один допустимый вариант",
  })
  .refine(
    (value) =>
      value.minValue === null || value.maxValue === null || value.minValue <= value.maxValue,
    { message: "Нижняя граница должна быть не больше верхней" },
  );

export type CreateParameterConstraintInput = z.infer<typeof createParameterConstraintSchema>;

// The database enforces ck_parameter_def_unit_required: a numeric parameter must carry a
// unit. Checking it here turns a database refusal into a 400 with a clear message, instead
// of a 500 that tells the methodologist nothing.
export const createParameterDefSchema = createParameterDefSchemaBase.refine(
  (value) => value.valueType !== "numeric" || Boolean(value.unit),
  { message: "Для числового параметра нужна единица измерения" },
);

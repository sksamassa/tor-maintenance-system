import { z } from "zod";

/**
 * Validation for parameter control and fault accounting.
 *
 * A reading carries exactly one value. The database enforces that with a check constraint;
 * repeating it here turns a 500 into a clear 400 for the caller, and keeps the two layers
 * consistent rather than letting one accept what the other refuses.
 */

export const valueTypeSchema = z.enum(["numeric", "enum", "boolean"]);

export const createParameterDefSchema = z.object({
  classifierId: z.coerce.number().int().positive(),
  code: z.string().trim().min(1).max(40),
  name: z.string().trim().min(1).max(200),
  unit: z.string().trim().max(20).nullable().default(null),
  valueType: valueTypeSchema,
  isRequired: z.boolean().default(false),
});

export const createReadingSchema = z
  .object({
    instanceId: z.coerce.number().int().positive(),
    parameterDefId: z.coerce.number().int().positive(),
    valueNum: z.coerce.number().finite().nullable().default(null),
    valueText: z.string().trim().max(200).nullable().default(null),
    valueBool: z.boolean().nullable().default(null),
    measuredAt: z.iso.datetime({ offset: true }).or(z.iso.date()).optional(),
    source: z.enum(["manual", "sensor", "imported"]).default("manual"),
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

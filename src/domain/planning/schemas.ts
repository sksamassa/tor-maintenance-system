import { z } from "zod";

import { dateOnlySchema, idSchema, timestampSchema } from "@/shared/zod-primitives";

/**
 * Request schemas for planning and accounting (bounded context `planning`).
 *
 * These describe the same contracts the routes validate against and are the source the
 * OpenAPI document will be generated from.
 */

export const planWorkStatusSchema = z.enum([
  "planned",
  "done",
  "deferred",
  "cancelled",
  "emergency",
]);

export const createPlanSchema = z
  .object({
    instanceId: idSchema.describe("Экземпляр изделия, для которого формируется план"),
    periodStart: dateOnlySchema.describe("Начало планируемого периода"),
    periodEnd: dateOnlySchema.describe("Окончание планируемого периода"),
  })
  .refine((value) => value.periodEnd >= value.periodStart, {
    message: "Окончание периода не может быть раньше начала",
    path: ["periodEnd"],
  });

export type CreatePlanInput = z.infer<typeof createPlanSchema>;

export const updatePlanWorkSchema = z
  .object({
    status: planWorkStatusSchema.optional(),
    deviationReason: z.string().trim().max(2000).nullable().optional(),
    dueDate: dateOnlySchema.nullable().optional(),
  })
  .refine((value) => Object.keys(value).length > 0, {
    message: "Нужно указать хотя бы одно изменяемое поле",
  });

export type UpdatePlanWorkInput = z.infer<typeof updatePlanWorkSchema>;

export const consumptionSchema = z.object({
  resourceTypeId: idSchema,
  quantity: z.number().min(0).max(1_000_000),
});

export const recordExecutionSchema = z.object({
  executedAt: timestampSchema,
  note: z.string().trim().max(2000).nullable().default(null),
  consumption: z.array(consumptionSchema).default([]),
});

export type RecordExecutionInput = z.infer<typeof recordExecutionSchema>;

export const addEmergencyWorkSchema = z.object({
  workTypeId: idSchema,
  note: z.string().trim().max(2000).nullable().default(null),
});

export type AddEmergencyWorkInput = z.infer<typeof addEmergencyWorkSchema>;

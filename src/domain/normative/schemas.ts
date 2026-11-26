import { z } from "zod";

import { dateOnlySchema, idSchema, requiredTextSchema } from "@/shared/zod-primitives";

/**
 * Request schemas for the normative base.
 *
 * These are the single source of truth for validation and for the OpenAPI contract
 * (constitution, Principle III).
 */

export const classifierKindSchema = z.enum(["class", "group", "model", "article"]);

export const createClassifierSchema = z.object({
  parentId: idSchema.nullable().default(null),
  code: requiredTextSchema,
  name: requiredTextSchema,
  kind: classifierKindSchema,
});

export type CreateClassifierInput = z.infer<typeof createClassifierSchema>;

export const updateClassifierSchema = z
  .object({
    name: requiredTextSchema.optional(),
    isActive: z.boolean().optional(),
  })
  .refine((value) => Object.keys(value).length > 0, {
    message: "Нужно указать хотя бы одно изменяемое поле",
  });

export type UpdateClassifierInput = z.infer<typeof updateClassifierSchema>;

export const createWorkTypeSchema = z.object({
  parentId: idSchema.nullable().default(null),
  code: requiredTextSchema,
  name: requiredTextSchema,
});

export type CreateWorkTypeInput = z.infer<typeof createWorkTypeSchema>;

export const updateWorkTypeSchema = z
  .object({
    name: requiredTextSchema.optional(),
    isActive: z.boolean().optional(),
  })
  .refine((value) => Object.keys(value).length > 0, {
    message: "Нужно указать хотя бы одно изменяемое поле",
  });

export const templateTargetKindSchema = z.enum(["model", "component"]);
export const templateStatusSchema = z.enum(["draft", "active", "retired"]);

export const createTemplateSchema = z
  .object({
    targetKind: templateTargetKindSchema,
    classifierId: idSchema,
    componentRef: requiredTextSchema.nullable().default(null),
    name: requiredTextSchema,
    validFrom: dateOnlySchema,
    validTo: dateOnlySchema.nullable().default(null),
  })
  .refine((value) => value.targetKind === "model" || value.componentRef !== null, {
    message: "Для шаблона составной части требуется componentRef",
    path: ["componentRef"],
  });

export type CreateTemplateInput = z.infer<typeof createTemplateSchema>;

export const updateTemplateSchema = z
  .object({
    name: requiredTextSchema.optional(),
    status: templateStatusSchema.optional(),
    validTo: dateOnlySchema.nullable().optional(),
  })
  .refine((value) => Object.keys(value).length > 0, {
    message: "Нужно указать хотя бы одно изменяемое поле",
  });

export const appendTemplateWorkSchema = z.object({
  workTypeId: idSchema,
  intervalDays: z.number().int().positive().nullable().default(null),
  durationHours: z.number().positive().nullable().default(null),
  note: z.string().trim().max(2000).nullable().default(null),
});

export type AppendTemplateWorkInput = z.infer<typeof appendTemplateWorkSchema>;

export const addResourceSchema = z.object({
  resourceTypeId: idSchema,
  quantity: z.number().positive().max(1_000_000),
});

export type AddResourceInput = z.infer<typeof addResourceSchema>;

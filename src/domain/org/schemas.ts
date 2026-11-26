import { z } from "zod";

/**
 * Validation for the organization model endpoints.
 *
 * `expression` accepts only the three supported forms. The database validator refuses
 * anything else as well; rejecting it here gives the caller a clear message before the
 * statement runs, and keeps the two layers in agreement rather than one silently
 * accepting what the other refuses.
 */

export const scopeKindSchema = z.enum(["work_class", "equipment", "storage_system"]);

export const constraintExpressionSchema = z
  .string()
  .trim()
  .max(200)
  .regex(
    /^(max_assignments:[1-9][0-9]{0,2}|requires_role:[a-z_]+|forbid_role:[a-z_]+)$/u,
    "Ожидается max_assignments:<n>, requires_role:<код> или forbid_role:<код>",
  );

export const createRoleConstraintSchema = z.object({
  roleId: z.coerce.number().int().positive(),
  scopeKind: scopeKindSchema.default("work_class"),
  scopeId: z.coerce.number().int().positive().nullable().default(null),
  expression: constraintExpressionSchema,
});

export const createRoleAssignmentSchema = z.object({
  roleId: z.coerce.number().int().positive(),
  userId: z.coerce.number().int().positive(),
  scopeKind: scopeKindSchema.default("work_class"),
  scopeId: z.coerce.number().int().positive().nullable().default(null),
  validFrom: z.iso.date().optional(),
  validTo: z.iso.date().nullable().optional(),
});

export type CreateRoleConstraintInput = z.infer<typeof createRoleConstraintSchema>;
export type CreateRoleAssignmentInput = z.infer<typeof createRoleAssignmentSchema>;

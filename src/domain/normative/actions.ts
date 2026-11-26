"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { requireRole } from "@/auth/require-role";
import { addResourceSchema, appendTemplateWorkSchema } from "@/domain/normative/schemas";
import { addTemplateWorkResource, appendTemplateWork } from "@/domain/normative/service";
import { userMessage } from "@/shared/errors";

/**
 * Append a work to a template from the UI.
 *
 * `seq` is never supplied by the client: the service assigns it from the current
 * maximum, so appends cannot collide and the order the methodologist sees is the order
 * stored (SC-001).
 */
/** Read an optional numeric form field; empty string means "not set". */
function optionalNumber(value: FormDataEntryValue | null): number | null {
  const raw = String(value ?? "").trim();
  return raw === "" ? null : Number(raw);
}

/** Read an optional text form field; blank means null. */
function optionalText(value: FormDataEntryValue | null): string | null {
  const raw = String(value ?? "").trim();
  return raw === "" ? null : raw;
}

export async function appendWorkAction(formData: FormData): Promise<void> {
  const actor = await requireRole("admin", "methodologist");

  const templateId = Number(formData.get("templateId"));
  if (!Number.isInteger(templateId) || templateId <= 0) {
    redirect("/templates?error=invalid");
  }

  const parsed = appendTemplateWorkSchema.safeParse({
    workTypeId: formData.get("workTypeId"),
    intervalDays: optionalNumber(formData.get("intervalDays")),
    durationHours: optionalNumber(formData.get("durationHours")),
    note: optionalText(formData.get("note")),
  });

  if (!parsed.success) {
    redirect("/templates?error=invalid");
  }

  try {
    await appendTemplateWork({ actorId: actor.id, templateId, ...parsed.data });
  } catch (error) {
    // Retired templates and unknown work types are refusals, not crashes.
    redirect(`/templates?error=${encodeURIComponent(userMessage(error, "Операция отклонена"))}`);
  }

  revalidatePath("/templates");
  redirect("/templates?created=1");
}

/**
 * Declare a required resource for a template work.
 *
 * The quantity is the normative requirement, not a consumption record; actual usage is
 * captured later when the work is executed.
 */
export async function addResourceAction(formData: FormData): Promise<void> {
  const actor = await requireRole("admin", "methodologist");

  const templateWorkId = Number(formData.get("templateWorkId"));
  if (!Number.isInteger(templateWorkId) || templateWorkId <= 0) {
    redirect("/templates?error=invalid");
  }

  const parsed = addResourceSchema.safeParse({
    resourceTypeId: formData.get("resourceTypeId"),
    quantity: optionalNumber(formData.get("quantity")),
  });

  if (!parsed.success) {
    redirect("/templates?error=invalid");
  }

  try {
    await addTemplateWorkResource({ actorId: actor.id, templateWorkId, ...parsed.data });
  } catch (error) {
    redirect(`/templates?error=${encodeURIComponent(userMessage(error, "Операция отклонена"))}`);
  }

  revalidatePath("/templates");
  redirect("/templates?created=1");
}

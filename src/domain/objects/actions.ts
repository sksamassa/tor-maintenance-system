"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { requireRole } from "@/auth/require-role";
import { createClassifier } from "@/domain/objects/service";
import { createClassifierSchema } from "@/domain/normative/schemas";

/**
 * Create a classifier node from the UI.
 *
 * Authorization is enforced here, not in the form: the form only hides controls for
 * convenience, while requireRole is what actually denies the write.
 */
export async function createClassifierAction(formData: FormData): Promise<void> {
  const actor = await requireRole("admin", "methodologist");

  const parentRaw = formData.get("parentId");
  const parsed = createClassifierSchema.safeParse({
    parentId: parentRaw ? parentRaw : null,
    code: formData.get("code"),
    name: formData.get("name"),
    kind: formData.get("kind"),
  });

  if (!parsed.success) {
    redirect("/classifiers?error=invalid");
  }

  try {
    await createClassifier({ actorId: actor.id, ...parsed.data });
  } catch {
    // Domain refusals (bad placement, duplicate code) surface as a message, not a crash.
    redirect("/classifiers?error=rejected");
  }

  revalidatePath("/classifiers");
  redirect("/classifiers?created=1");
}

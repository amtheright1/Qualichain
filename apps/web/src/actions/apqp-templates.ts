"use server";

import { saveApqpTemplateSchema } from "@qualichain/validation";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { saveApqpTemplate } from "@/server/apqp-template-services";
import { ServiceError } from "@/server/services";
import { requireRequestContext } from "@/server/session";

export async function saveApqpTemplateAction(
  _previous: { error?: string },
  form: FormData,
): Promise<{ error?: string }> {
  const { db, actor } = await requireRequestContext();
  const field = (name: string) => String(form.get(name) ?? "").trim();
  const phases = Array.from({ length: 5 }, (_, index) => ({
    name: field(`phase${index}`),
    deliverables: field(`deliverables${index}`)
      .split(/\r?\n/)
      .filter((line) => line.trim())
      .map((line) => {
        const [code, title, ...description] = line.split("|").map((part) => part.trim());
        return { code, title, description: description.join(" | ") || undefined };
      }),
  }));
  const parsed = saveApqpTemplateSchema.safeParse({
    code: field("code"),
    name: field("name"),
    description: field("description") || undefined,
    version: field("version"),
    phases,
  });
  if (!parsed.success) return { error: "apqp_template_invalid" };
  let id: string;
  try {
    id = (await saveApqpTemplate(db, actor, parsed.data)).id;
  } catch (error) {
    return { error: error instanceof ServiceError ? error.code : "apqp_template_invalid" };
  }
  revalidatePath("/apqp");
  revalidatePath("/apqp/templates");
  redirect(`/apqp/templates?template=${id}`);
}

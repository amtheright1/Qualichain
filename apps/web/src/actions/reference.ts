"use server";

import {
  createCharacteristicClassSchema,
  createCharacteristicSchema,
  createCustomerSymbolSchema,
  createProcessSchema,
  createProcessStepSchema,
  createProductRevisionSchema,
  createProductSchema,
  createWorkElementCategorySchema,
  createWorkElementSchema,
  firstValidationError,
  linkCharacteristicSchema,
  unlinkCharacteristicSchema,
} from "@qualichain/validation";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import type { FormState } from "@/lib/form-state";
import { safeRedirectPath } from "@/lib/form-state";
import {
  createCharacteristic,
  createCharacteristicClass,
  createCustomerSymbol,
  createProcess,
  createProcessStep,
  createProduct,
  createProductRevision,
  createWorkElement,
  createWorkElementCategory,
  linkCharacteristicToStep,
  unlinkCharacteristicFromStep,
} from "@/server/reference-services";
import { ServiceError } from "@/server/services";
import { requireRequestContext } from "@/server/session";

function value(formData: FormData, key: string): string | undefined {
  const entry = formData.get(key);
  return typeof entry === "string" ? entry : undefined;
}

function nullableValue(formData: FormData, key: string): string | null {
  const entry = value(formData, key);
  return entry && entry.length > 0 ? entry : null;
}

function errorCode(error: unknown): string {
  return error instanceof ServiceError ? error.code : "unknown";
}

function refreshReference(): void {
  revalidatePath("/reference");
  revalidatePath("/reference/processes");
  revalidatePath("/reference/settings");
  revalidatePath("/dashboard");
}

export async function createProductAction(
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  const context = await requireRequestContext();
  const parsed = createProductSchema.safeParse({
    code: value(formData, "code"),
    name: value(formData, "name"),
    description: value(formData, "description"),
  });
  if (!parsed.success) {
    return { error: firstValidationError(parsed.error) };
  }

  try {
    await createProduct(context.db, context.actor, parsed.data);
  } catch (error) {
    return { error: errorCode(error) };
  }

  refreshReference();
  redirect("/reference?created=product");
}

export async function createProductRevisionAction(
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  const context = await requireRequestContext();
  const parsed = createProductRevisionSchema.safeParse({
    productId: value(formData, "productId"),
    revision: value(formData, "revision"),
    label: value(formData, "label"),
    projectId: nullableValue(formData, "projectId"),
    siteId: nullableValue(formData, "siteId"),
  });
  if (!parsed.success) {
    return { error: firstValidationError(parsed.error) };
  }

  try {
    await createProductRevision(context.db, context.actor, parsed.data);
  } catch (error) {
    return { error: errorCode(error) };
  }

  refreshReference();
  redirect("/reference?created=revision");
}

export async function createProcessAction(
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  const context = await requireRequestContext();
  const parsed = createProcessSchema.safeParse({
    productRevisionId: value(formData, "productRevisionId"),
    code: value(formData, "code"),
    name: value(formData, "name"),
    siteId: nullableValue(formData, "siteId"),
  });
  if (!parsed.success) {
    return { error: firstValidationError(parsed.error) };
  }

  try {
    await createProcess(context.db, context.actor, parsed.data);
  } catch (error) {
    return { error: errorCode(error) };
  }

  refreshReference();
  redirect("/reference/processes?created=process");
}

export async function createProcessStepAction(
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  const context = await requireRequestContext();
  const parsed = createProcessStepSchema.safeParse({
    processId: value(formData, "processId"),
    sequence: value(formData, "sequence"),
    code: value(formData, "code"),
    name: value(formData, "name"),
    description: value(formData, "description"),
  });
  if (!parsed.success) {
    return { error: firstValidationError(parsed.error) };
  }

  try {
    await createProcessStep(context.db, context.actor, parsed.data);
  } catch (error) {
    return { error: errorCode(error) };
  }

  refreshReference();
  redirect("/reference/processes?created=step");
}

export async function createWorkElementAction(
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  const context = await requireRequestContext();
  const parsed = createWorkElementSchema.safeParse({
    processStepId: value(formData, "processStepId"),
    categoryId: value(formData, "categoryId"),
    name: value(formData, "name"),
    description: value(formData, "description"),
  });
  if (!parsed.success) {
    return { error: firstValidationError(parsed.error) };
  }

  try {
    await createWorkElement(context.db, context.actor, parsed.data);
  } catch (error) {
    return { error: errorCode(error) };
  }

  refreshReference();
  redirect("/reference/processes?created=element");
}

export async function createCharacteristicAction(
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  const context = await requireRequestContext();
  const parsed = createCharacteristicSchema.safeParse({
    productRevisionId: value(formData, "productRevisionId"),
    classId: value(formData, "classId"),
    customerSymbolId: nullableValue(formData, "customerSymbolId"),
    code: value(formData, "code"),
    name: value(formData, "name"),
    description: value(formData, "description"),
    unit: value(formData, "unit"),
    nominalValue: value(formData, "nominalValue"),
    lowerLimit: value(formData, "lowerLimit"),
    upperLimit: value(formData, "upperLimit"),
  });
  if (!parsed.success) {
    return { error: firstValidationError(parsed.error) };
  }

  try {
    await createCharacteristic(context.db, context.actor, parsed.data);
  } catch (error) {
    return { error: errorCode(error) };
  }

  refreshReference();
  redirect("/reference?created=characteristic");
}

export async function createCustomerSymbolAction(
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  const context = await requireRequestContext();
  const parsed = createCustomerSymbolSchema.safeParse({
    code: value(formData, "code"),
    label: value(formData, "label"),
    description: value(formData, "description"),
  });
  if (!parsed.success) {
    return { error: firstValidationError(parsed.error) };
  }

  try {
    await createCustomerSymbol(context.db, context.actor, parsed.data);
  } catch (error) {
    return { error: errorCode(error) };
  }

  refreshReference();
  redirect("/reference/settings?created=symbol");
}

export async function createCharacteristicClassAction(
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  const context = await requireRequestContext();
  const parsed = createCharacteristicClassSchema.safeParse({
    code: value(formData, "code"),
    label: value(formData, "label"),
    description: value(formData, "description"),
  });
  if (!parsed.success) {
    return { error: firstValidationError(parsed.error) };
  }

  try {
    await createCharacteristicClass(context.db, context.actor, parsed.data);
  } catch (error) {
    return { error: errorCode(error) };
  }

  refreshReference();
  redirect("/reference/settings?created=class");
}

export async function createWorkElementCategoryAction(
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  const context = await requireRequestContext();
  const parsed = createWorkElementCategorySchema.safeParse({
    code: value(formData, "code"),
    label: value(formData, "label"),
    description: value(formData, "description"),
  });
  if (!parsed.success) {
    return { error: firstValidationError(parsed.error) };
  }

  try {
    await createWorkElementCategory(context.db, context.actor, parsed.data);
  } catch (error) {
    return { error: errorCode(error) };
  }

  refreshReference();
  redirect("/reference/settings?created=category");
}

export async function linkCharacteristicFormAction(formData: FormData): Promise<void> {
  const context = await requireRequestContext();
  const returnTo = safeRedirectPath(formData.get("returnTo"), "/reference");
  const parsed = linkCharacteristicSchema.safeParse({
    characteristicId: value(formData, "characteristicId"),
    processStepId: value(formData, "processStepId"),
  });
  if (!parsed.success) {
    redirect(`${returnTo}?error=${encodeURIComponent(firstValidationError(parsed.error))}`);
  }

  try {
    await linkCharacteristicToStep(context.db, context.actor, parsed.data);
  } catch (error) {
    redirect(`${returnTo}?error=${encodeURIComponent(errorCode(error))}`);
  }

  refreshReference();
  revalidatePath(returnTo);
  redirect(`${returnTo}?linked=1`);
}

export async function unlinkCharacteristicFormAction(formData: FormData): Promise<void> {
  const context = await requireRequestContext();
  const returnTo = safeRedirectPath(formData.get("returnTo"), "/reference");
  const parsed = unlinkCharacteristicSchema.safeParse({
    characteristicId: value(formData, "characteristicId"),
    processStepId: value(formData, "processStepId"),
  });
  if (!parsed.success) {
    redirect(`${returnTo}?error=${encodeURIComponent(firstValidationError(parsed.error))}`);
  }

  try {
    await unlinkCharacteristicFromStep(context.db, context.actor, parsed.data);
  } catch (error) {
    redirect(`${returnTo}?error=${encodeURIComponent(errorCode(error))}`);
  }

  refreshReference();
  revalidatePath(returnTo);
  redirect(`${returnTo}?unlinked=1`);
}

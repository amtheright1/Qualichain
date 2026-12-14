"use server";

import { revalidatePath } from "next/cache";
import { confirmIndustrialImport, prepareIndustrialImport } from "@/server/industrial-import";
import { ServiceError } from "@/server/services";
import { requireRequestContext } from "@/server/session";

export type ImportState = {
  error?: string;
  result?: Awaited<ReturnType<typeof prepareIndustrialImport>>;
  imported?: number;
};

export async function previewImport(_previous: ImportState, data: FormData): Promise<ImportState> {
  const { db, actor } = await requireRequestContext();
  try {
    const file = data.get("file");
    if (!(file instanceof File)) return { error: "industrial_import_file" };
    const result = await prepareIndustrialImport(db, actor, file, {
      category: data.get("category"),
      sheet: data.get("sheet") || undefined,
      mapping: data.get("mapping") || undefined,
      update: data.get("update") === "on",
    });
    return { result };
  } catch (error) {
    return { error: error instanceof ServiceError ? error.code : "industrial_import_file" };
  }
}

export async function confirmImport(previous: ImportState, data: FormData): Promise<ImportState> {
  const { db, actor } = await requireRequestContext();
  try {
    const imported = await confirmIndustrialImport(db, actor, {
      id: data.get("id"),
      numbers: data.getAll("rows"),
    });
    for (const path of [
      "/reference",
      "/reference/exchange",
      "/reference/articles",
      "/reference/bom",
      "/reference/parties",
      "/reference/units",
      "/reference/resources",
      "/reference/routings",
    ]) {
      revalidatePath(path);
    }
    revalidatePath("/reference/bom/[id]", "page");
    revalidatePath("/reference/routings/[id]", "page");
    revalidatePath("/reference/revisions/[id]", "page");
    return { imported };
  } catch (error) {
    return {
      ...previous,
      error: error instanceof ServiceError ? error.code : "industrial_import_conflict",
    };
  }
}

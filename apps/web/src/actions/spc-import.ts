"use server";

import { revalidatePath } from "next/cache";
import { ServiceError } from "@/server/services";
import { requireRequestContext } from "@/server/session";
import { importSpcCsv, SpcImportRowError } from "@/server/spc-import";

type ImportState = {
  error?: string;
  row?: number;
  result?: { imported: number; duplicates: number };
};

export async function importSpcFile(_previous: ImportState, form: FormData): Promise<ImportState> {
  const { db, actor } = await requireRequestContext();
  const file = form.get("file");
  if (!(file instanceof File)) return { error: "spc_import_file" };
  try {
    const characteristicId = String(form.get("characteristicId") ?? "");
    const result = await importSpcCsv(db, actor, file, {
      characteristicId,
      instrumentId: form.get("instrumentId"),
      kind: form.get("kind"),
    });
    revalidatePath(`/spc/characteristics/${characteristicId}`);
    return { result };
  } catch (error) {
    return {
      error: error instanceof ServiceError ? error.code : "spc_import_file",
      row: error instanceof SpcImportRowError ? error.row : undefined,
    };
  }
}

"use server";

import { DEFAULT_PPAP_DEMO_PROFILE } from "@qualichain/db/demo";
import { revalidatePath } from "next/cache";
import type { FormState } from "@/lib/form-state";
import { getLocale } from "@/lib/i18n";
import { inviteClient, revokeClient } from "@/server/ppap-external";
import {
  assemblePpapSubmission,
  createPpapProfile,
  createPpapSubmission,
  setPpapManualAttachment,
  signPpapPsw,
} from "@/server/ppap-services";
import { ServiceError } from "@/server/services";
import { requireRequestContext } from "@/server/session";

const field = (form: FormData, key: string) => String(form.get(key) ?? "").trim();
const uuidValue = (value: string) => {
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value))
    throw new ServiceError("invalid_ppap_input", 400);
  return value;
};
const uuid = (form: FormData, key: string) => uuidValue(field(form, key));

const DEMO_ELEMENTS = DEFAULT_PPAP_DEMO_PROFILE.elements.map((element) => ({
  code: element.code,
  label: element.label,
  sequence: element.sequence,
  sourceKind: element.sourceKind,
  sourceSelector: "sourceSelector" in element ? element.sourceSelector : null,
}));

export async function ppapAction(_previous: FormState, form: FormData): Promise<FormState> {
  const { db, actor } = await requireRequestContext();
  const projectId = field(form, "projectId");
  const submissionId = field(form, "submissionId");
  const kind = field(form, "kind");
  try {
    switch (kind) {
      case "external":
        await inviteClient(db, actor, {
          submissionId: uuid(form, "submissionId"),
          email: field(form, "email"),
          reason: field(form, "reason"),
          locale: await getLocale(),
          days: Number(field(form, "days")),
        });
        break;
      case "revoke":
        await revokeClient(
          db,
          actor,
          uuid(form, "submissionId"),
          uuid(form, "id"),
          field(form, "reason"),
        );
        break;
      case "profile": {
        const levels: {
          level: number;
          label: string;
          requiredElementCodes: string[];
        }[] = [];
        for (const level of [1, 2, 3, 4, 5]) {
          const label = field(form, `levelLabel${level}`);
          const codes = [
            ...new Set(
              field(form, `levelCodes${level}`)
                .split(",")
                .map((code) => code.trim())
                .filter(Boolean),
            ),
          ];
          if (!label && codes.length === 0) continue;
          levels.push({ level, label, requiredElementCodes: codes });
        }
        await createPpapProfile(db, actor, {
          requirementId: field(form, "requirementId") || undefined,
          code: field(form, "code"),
          name: field(form, "name"),
          version: Number(field(form, "version")),
          elements: DEMO_ELEMENTS,
          levels,
        });
        break;
      }
      case "submission": {
        const [profileId, level] = field(form, "profileLevel").split("|");
        await createPpapSubmission(db, actor, {
          projectId: uuid(form, "projectId"),
          productRevisionId: uuid(form, "productRevisionId"),
          profileId: uuidValue(profileId ?? ""),
          level: Number(level),
          code: field(form, "code"),
        });
        break;
      }
      case "assemble":
        await assemblePpapSubmission(db, actor, uuid(form, "submissionId"));
        break;
      case "manual_attachment": {
        const selected = field(form, "attachmentId");
        await setPpapManualAttachment(db, actor, {
          submissionId: uuid(form, "submissionId"),
          itemId: uuid(form, "itemId"),
          attachmentId: selected === "remove" ? null : uuidValue(selected),
          reason: field(form, "reason"),
        });
        break;
      }
      case "sign":
        await signPpapPsw(db, actor, {
          submissionId: uuid(form, "submissionId"),
          statement: field(form, "statement"),
          signatureIntent: field(form, "signatureIntent"),
          confirmed: field(form, "confirmed") === "on",
        });
        break;
      default:
        throw new ServiceError("invalid_ppap_input", 400);
    }
  } catch (error) {
    return { error: error instanceof ServiceError ? error.code : "invalid_ppap_input" };
  }
  revalidatePath("/ppap");
  revalidatePath("/ppap/profiles");
  if (projectId) revalidatePath(`/ppap/projects/${projectId}`);
  if (projectId && submissionId)
    revalidatePath(`/ppap/projects/${projectId}/submissions/${submissionId}`);
  const success: Record<string, string> = {
    profile: "ppap.profileSaved",
    submission: "ppap.submissionSaved",
    assemble: "ppap.reassembled",
    manual_attachment: "ppap.manualSaved",
    sign: "ppap.pswSignedSave",
  };
  return { success: success[kind] ?? "ppap.saved" };
}

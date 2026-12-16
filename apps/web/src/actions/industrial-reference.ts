"use server";

import {
  archiveArticleSchema,
  attachRevisionSchema,
  closeApplicabilitySchema,
  createCharacteristicSchema,
  createProductRevisionSchema,
  createProductSchema,
  scheduleApplicabilitySchema,
} from "@qualichain/validation";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import type { FormState } from "../lib/form-state";
import { activateApqpProjectDraft, saveApqpProjectDraft } from "../server/apqp-services";
import { MAX_ATTACHMENT_BYTES } from "../server/attachment-storage";
import {
  createIndustrialBom,
  removeIndustrialBomLine,
  saveIndustrialBomLine,
  sealIndustrialBom,
} from "../server/industrial-bom";
import {
  archiveIndustrialParty,
  createIndustrialFamily,
  editIndustrialDirectory,
  linkIndustrialArticleReference,
  saveIndustrialArticleDetails,
  saveIndustrialParty,
  versionIndustrialCustomerClassification,
  versionIndustrialCustomerRequirement,
} from "../server/industrial-catalogue";
import {
  decideIndustrialDocument,
  linkIndustrialDocument,
  removeIndustrialDocumentMarker,
  saveIndustrialDocumentMarker,
  storeIndustrialDocument,
} from "../server/industrial-documents";
import { decideIndustrialImpact } from "../server/industrial-impact";
import { versionIndustrialProcessSpecification } from "../server/industrial-process-specification";
import {
  archiveIndustrialArticle,
  attachIndustrialRevision,
  closeIndustrialApplicability,
  scheduleIndustrialApplicability,
  updateIndustrialArticle,
} from "../server/industrial-reference";
import {
  addIndustrialOperationUse,
  changeIndustrialResourceStatus,
  createIndustrialLocation,
  createIndustrialResource,
  createIndustrialRouting,
  linkIndustrialRoutingEdge,
  removeIndustrialRoutingEdge,
  saveIndustrialRoutingOperation,
  sealIndustrialRouting,
} from "../server/industrial-routing";
import {
  addIndustrialInfluence,
  convertIndustrialUnit,
  createIndustrialUnit,
} from "../server/industrial-specification";
import {
  bulkUpdateIndustrialArticleType,
  deleteIndustrialView,
  saveIndustrialView,
} from "../server/industrial-table-actions";
import { decideIndustrialTask, saveIndustrialTask } from "../server/industrial-work";
import {
  createCharacteristic,
  createProduct,
  createProductRevision,
} from "../server/reference-services";
import { ServiceError } from "../server/services";
import { requireRequestContext } from "../server/session";

export type IndustrialOperation =
  | "product"
  | "edit"
  | "archive"
  | "revision"
  | "specification"
  | "attach"
  | "schedule"
  | "close"
  | "party"
  | "partyArchive"
  | "directoryEdit"
  | "family"
  | "articleDetails"
  | "articleReference"
  | "customerRequirement"
  | "customerClassification"
  | "processSpecificationVersion"
  | "tableViewSave"
  | "tableViewDelete"
  | "articleBulkType"
  | "bomCreate"
  | "bomLine"
  | "bomRemove"
  | "bomSeal"
  | "documentUpload"
  | "documentDecision"
  | "documentLink"
  | "documentMarker"
  | "documentMarkerRemove"
  | "industrialLocation"
  | "industrialResource"
  | "industrialResourceStatus"
  | "routingCreate"
  | "routingOperation"
  | "routingEdge"
  | "routingEdgeRemove"
  | "routingUse"
  | "routingSeal"
  | "unitCreate"
  | "unitConvert"
  | "workTask"
  | "workDecision"
  | "impactDecision"
  | "apqpDraftSave"
  | "apqpDraftActivate"
  | "influence";

export async function industrialAction(
  operation: IndustrialOperation,
  _previous: FormState,
  data: FormData,
): Promise<FormState> {
  const { db, actor } = await requireRequestContext();
  if (actor.industrialAccess === false) return { error: "forbidden" };
  const values = Object.fromEntries(
    [...data.entries()].filter(
      (entry): entry is [string, string] => typeof entry[1] === "string" && entry[1] !== "",
    ),
  );
  let destination: string | undefined;
  try {
    switch (operation) {
      case "tableViewSave":
        await saveIndustrialView(db, actor, values);
        break;
      case "tableViewDelete":
        await deleteIndustrialView(db, actor, values);
        break;
      case "articleBulkType": {
        const articles = data.getAll("item").map((entry) => {
          const [id, revision] = typeof entry === "string" ? entry.split("|") : [];
          return { id, revision };
        });
        const updated = await bulkUpdateIndustrialArticleType(db, actor, { ...values, articles });
        revalidatePath("/reference/articles");
        revalidatePath("/reference/articles/[id]", "page");
        return { result: String(updated) };
      }
      case "processSpecificationVersion": {
        const result = await versionIndustrialProcessSpecification(db, actor, values);
        revalidatePath(
          `/reference/characteristics/${result.sourceSpecificationId}/process-versions`,
        );
        return { success: "saved" };
      }
      case "apqpDraftSave": {
        const draft = await saveApqpProjectDraft(db, actor, values);
        revalidatePath("/apqp");
        revalidatePath(`/apqp/drafts/${draft.id}`);
        if (!values.id) {
          destination = `/apqp/drafts/${draft.id}`;
          break;
        }
        return { success: "saved" };
      }
      case "apqpDraftActivate": {
        const id = await activateApqpProjectDraft(db, actor, values);
        revalidatePath("/apqp");
        revalidatePath("/dashboard");
        destination = `/apqp/projects/${id}`;
        break;
      }
      case "impactDecision": {
        const decision = await decideIndustrialImpact(db, actor, values);
        revalidatePath(`/reference/characteristics/${decision.successorId}/impact`);
        revalidatePath("/my-work");
        revalidatePath(`/my-work/${decision.projectId}`);
        return { success: "saved" };
      }
      case "workTask": {
        const preliminaryApprovers = [values.preliminaryFirst, values.preliminarySecond].filter(
          (item): item is string => Boolean(item),
        );
        const deliverableId = data.has("deliverableId")
          ? (values.deliverableId ?? null)
          : undefined;
        const task = await saveIndustrialTask(db, actor, {
          ...values,
          preliminaryApprovers,
          predecessorId: data.has("predecessorId") ? (values.predecessorId ?? null) : undefined,
          gateReviewId: data.has("gateReviewId") ? (values.gateReviewId ?? null) : undefined,
          deliverableId,
        });
        revalidatePath("/my-work");
        revalidatePath(`/my-work/${task.projectId}`);
        revalidatePath(`/apqp/projects/${task.projectId}`);
        return { success: "saved" };
      }
      case "workDecision": {
        const task = await decideIndustrialTask(db, actor, values);
        revalidatePath("/my-work");
        revalidatePath(`/my-work/${task.projectId}`);
        revalidatePath(`/apqp/projects/${task.projectId}`);
        return { success: "saved" };
      }
      case "unitCreate":
        await createIndustrialUnit(db, actor, values);
        break;
      case "unitConvert": {
        const result = await convertIndustrialUnit(db, actor, values);
        return { result: `${result.value} ${result.symbol}` };
      }
      case "influence":
        await addIndustrialInfluence(db, actor, values);
        break;
      case "industrialLocation":
        await createIndustrialLocation(db, actor, values);
        break;
      case "industrialResource":
        await createIndustrialResource(db, actor, values);
        break;
      case "industrialResourceStatus":
        await changeIndustrialResourceStatus(db, actor, values);
        break;
      case "routingCreate": {
        const id = await createIndustrialRouting(db, actor, values);
        destination = `/reference/routings/${id}`;
        break;
      }
      case "routingOperation":
        await saveIndustrialRoutingOperation(db, actor, values);
        break;
      case "routingEdge":
        await linkIndustrialRoutingEdge(db, actor, values);
        break;
      case "routingEdgeRemove":
        await removeIndustrialRoutingEdge(db, actor, values);
        break;
      case "routingUse": {
        const [type, targetId] = values.target?.split(":") ?? [];
        await addIndustrialOperationUse(db, actor, { ...values, type, targetId });
        break;
      }
      case "routingSeal":
        await sealIndustrialRouting(db, actor, values);
        break;
      case "documentUpload": {
        const file = data.get("file");
        if (!(file instanceof File) || !file.size || file.size > MAX_ATTACHMENT_BYTES)
          return { error: "attachment_size_invalid" };
        const id = await storeIndustrialDocument(db, actor, values, {
          name: file.name,
          mimeType: file.type,
          bytes: Buffer.from(await file.arrayBuffer()),
        });
        destination = `/reference/library/${id}`;
        break;
      }
      case "documentDecision":
        await decideIndustrialDocument(db, actor, values);
        break;
      case "documentLink": {
        const [type, targetId] = values.target?.split(":") ?? [];
        await linkIndustrialDocument(db, actor, { ...values, type, targetId });
        break;
      }
      case "documentMarker":
        await saveIndustrialDocumentMarker(db, actor, values);
        break;
      case "documentMarkerRemove":
        await removeIndustrialDocumentMarker(db, actor, values);
        break;
      case "bomCreate": {
        const id = await createIndustrialBom(db, actor, values);
        destination = `/reference/bom/${id}`;
        break;
      }
      case "bomLine":
        await saveIndustrialBomLine(db, actor, values);
        break;
      case "bomRemove":
        await removeIndustrialBomLine(db, actor, values);
        break;
      case "bomSeal":
        await sealIndustrialBom(db, actor, values);
        break;
      case "party":
        await saveIndustrialParty(db, actor, values);
        break;
      case "partyArchive":
        await archiveIndustrialParty(db, actor, values);
        break;
      case "directoryEdit":
        await editIndustrialDirectory(db, actor, values);
        break;
      case "family":
        await createIndustrialFamily(db, actor, values);
        break;
      case "articleDetails":
        await saveIndustrialArticleDetails(db, actor, values);
        break;
      case "articleReference":
        await linkIndustrialArticleReference(db, actor, values);
        break;
      case "customerRequirement":
        await versionIndustrialCustomerRequirement(db, actor, values);
        break;
      case "customerClassification":
        await versionIndustrialCustomerClassification(db, actor, values);
        break;
      case "product": {
        if (actor.siteId) return { error: "forbidden" };
        const article = await createProduct(db, actor, createProductSchema.parse(values));
        destination = `/reference/articles/${article.id}?saved=1`;
        break;
      }
      case "edit": {
        const parsed = createProductSchema.omit({ code: true }).parse(values);
        const ids = archiveArticleSchema
          .omit({ reason: true })
          .parse({ ...values, expectedUpdatedAt: new Date(values.expectedUpdatedAt ?? "") });
        await updateIndustrialArticle(db, actor, { ...ids, ...parsed });
        break;
      }
      case "archive":
        await archiveIndustrialArticle(
          db,
          actor,
          archiveArticleSchema.parse({
            ...values,
            expectedUpdatedAt: new Date(values.expectedUpdatedAt ?? ""),
          }),
        );
        break;
      case "revision": {
        const revision = await createProductRevision(
          db,
          actor,
          createProductRevisionSchema.parse(values),
        );
        destination = `/reference/revisions/${revision.id}?saved=1`;
        break;
      }
      case "specification": {
        const spec = await createCharacteristic(
          db,
          actor,
          createCharacteristicSchema.parse(values),
        );
        destination = `/reference/characteristics/${spec.id}?saved=1`;
        break;
      }
      case "attach": {
        const [siteId, projectId] = values.target?.split(":") ?? [];
        await attachIndustrialRevision(
          db,
          actor,
          attachRevisionSchema.parse(
            values.target ? { ...values, siteId, projectId: projectId || null } : values,
          ),
        );
        break;
      }
      case "schedule":
        await scheduleIndustrialApplicability(db, actor, scheduleApplicabilitySchema.parse(values));
        break;
      case "close":
        await closeIndustrialApplicability(
          db,
          actor,
          closeApplicabilitySchema.parse({
            ...values,
            expectedEndsOn: values.expectedEndsOn ?? null,
          }),
        );
        break;
      default:
        return { error: "invalid_input" };
    }
  } catch (error) {
    if (error instanceof ServiceError) return { error: error.code };
    if (error instanceof Error && "issues" in error && Array.isArray(error.issues)) {
      return {
        error: "invalid_input",
        fieldErrors: Object.fromEntries(
          error.issues.map((issue) => [String(issue.path[0]), issue.message]),
        ),
      };
    }
    return { error: "unknown" };
  }
  revalidatePath("/reference");
  revalidatePath("/reference/articles");
  revalidatePath("/reference/articles/[id]", "page");
  revalidatePath("/reference/revisions/[id]", "page");
  revalidatePath("/reference/characteristics");
  revalidatePath("/reference/characteristics/[id]", "page");
  revalidatePath("/reference/units");
  revalidatePath("/reference/parties");
  revalidatePath("/reference/parties/[id]", "page");
  revalidatePath("/reference/bom");
  revalidatePath("/reference/bom/[id]", "page");
  revalidatePath("/reference/library");
  revalidatePath("/reference/library/[id]", "page");
  revalidatePath("/reference/resources");
  revalidatePath("/reference/routings");
  revalidatePath("/reference/routings/[id]", "page");
  if (destination) redirect(destination);
  return { success: "saved" };
}

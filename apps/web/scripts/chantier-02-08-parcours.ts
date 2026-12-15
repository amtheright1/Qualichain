import { ensureApqpDemoTemplate } from "@qualichain/db/apqp-template";
import { DEFAULT_PPAP_DEMO_PROFILE } from "@qualichain/db/demo";
import { initializeProjectFromTemplate, listApqpTemplates } from "../src/server/apqp-services";
import { uploadProjectAttachment } from "../src/server/attachment-services";
import {
  createControlPlanFromPfmea,
  createPlanPhaseProfile,
  getControlPlanRevision,
  prepareDraftControlPlanPackage,
  updateControlPlanLine,
  verifyControlPlanLine,
} from "../src/server/control-plan-services";
import {
  addFmeaCause,
  addFmeaFailureChain,
  addFmeaFailureMode,
  addFmeaFunction,
  createFmea,
  createFmeaRatingProfile,
  listFmeaStructure,
  setPfmeaControl,
} from "../src/server/fmea-services";
import { transitionFmea } from "../src/server/fmea-workflow";
import { addCalibration, createMsaRuleSet, recordMsaStudy } from "../src/server/msa-services";
import { reviewMsaStudy } from "../src/server/msa-study-services";
import {
  createPpapProfile,
  createPpapSubmission,
  getPpapSubmission,
} from "../src/server/ppap-services";
import type { Actor, DbExecutor } from "../src/server/services";
import {
  createSpcRuleSet,
  evaluateChart,
  ingestMeasurement,
  recordCapabilityStudy,
} from "../src/server/spc-services";

export async function createProductionRecipeChain(
  db: DbExecutor,
  actors: { admin: Actor; manager: Actor; quality: Actor },
  ids: {
    projectId: string;
    revisionId: string;
    routingId: string;
    operationId: string;
    specificationId: string;
    instrumentId: string;
    workstationId: string;
  },
) {
  const { admin, manager, quality } = actors;
  await ensureApqpDemoTemplate(db, admin.tenantId);
  const [template] = await listApqpTemplates(db, admin);
  if (!template) throw new Error("Modèle APQP de recette indisponible");
  await initializeProjectFromTemplate(db, admin, {
    projectId: ids.projectId,
    templateId: template.id,
    teamMembershipIds: [],
  });

  const rating = await createFmeaRatingProfile(db, admin, {
    code: "MEGA-RISQUE",
    name: "Cotation fictive",
    version: 1,
    scaleMin: 1,
    scaleMax: 10,
    scales: [],
    apRules: [],
  });
  const pfmea = await createFmea(db, manager, {
    code: "MEGA-PFMEA",
    name: "Analyse du sertissage",
    projectId: ids.projectId,
    productRevisionId: ids.revisionId,
    routingVersionId: ids.routingId,
    type: "pfmea",
    description: null,
    ratingProfileId: rating.id,
  });
  const node = (await listFmeaStructure(db, manager, pfmea.id)).find(
    (row) => row.routingOperationId === ids.operationId,
  );
  if (!node) throw new Error("Opération de gamme absente de la PFMEA de recette");
  const operation = { fmeaId: pfmea.id };
  const func = await addFmeaFunction(db, manager, {
    ...operation,
    structureNodeId: node.id,
    functionText: "Mesurer la hauteur de sertissage",
  });
  const chain = await addFmeaFailureChain(db, manager, {
    ...operation,
    functionId: func.id,
    effect: "Connecteur intermittent",
    severity: 8,
  });
  const mode = await addFmeaFailureMode(db, manager, {
    ...operation,
    chainId: chain.id,
    text: "Sertissage trop haut",
  });
  const cause = await addFmeaCause(db, manager, {
    ...operation,
    modeId: mode.id,
    text: "Usure de la matrice",
    characteristicId: ids.specificationId,
    occurrence: 3,
    detection: 3,
  });
  await setPfmeaControl(db, manager, {
    ...operation,
    sourceKind: "cause",
    sourceId: cause.id,
    controlKind: "detection",
    text: "Contrôler au micromètre",
  });
  await transitionFmea(db, manager, {
    ...operation,
    action: "submitted",
    comment: "Soumission de recette",
  });
  await transitionFmea(db, quality, {
    ...operation,
    action: "approved",
    comment: "Relecture qualité du jeu fictif",
    confirmed: true,
  });

  const profile = await createPlanPhaseProfile(db, admin, {
    name: "Phases MEGA fictives",
    version: 1,
    phases: (["prototype", "prelaunch", "safe_launch", "production"] as const).map((code) => ({
      code,
      exitCriteria: ["Vérification interne du scénario fictif"],
    })),
  });
  const { revisionId: planId } = await createControlPlanFromPfmea(db, manager, {
    fmeaId: pfmea.id,
    profileId: profile.id,
    code: "MEGA-PDS",
    name: "Contrôle du sertissage",
  });
  const [line] = (await getControlPlanRevision(db, quality, planId)).lines;
  if (
    line?.characteristicId !== ids.specificationId ||
    line.routingOperationId !== ids.operationId
  ) {
    throw new Error("Provenance du plan de surveillance incorrecte");
  }
  await updateControlPlanLine(db, manager, {
    revisionId: planId,
    lineId: line.id,
    measurementMethod: "Lecture au micromètre",
    measurementMeans: "MEGA-INS",
    sample: "5 pièces",
    frequency: "Toutes les heures",
    reactionPlan: "Arrêter puis isoler le lot",
  });
  const day = (offset: number) =>
    new Date(Date.now() + offset * 86_400_000).toISOString().slice(0, 10);
  const calibration = await addCalibration(db, admin, {
    instrumentId: ids.instrumentId,
    performedAt: day(-2),
    dueAt: day(30),
    passed: true,
    certificate: "MEGA-CERT-FICTIF",
  });
  const rules = await createMsaRuleSet(db, admin, {
    code: "MEGA-MSA",
    version: 1,
    provenance: "Politique synthétique appliquée dans le jeu isolé",
    validated: true,
    ndcFactor: 1.41,
    maxPercentRr: 50,
    minKappa: 0.9,
  });
  const study = await recordMsaStudy(db, admin, {
    instrumentId: ids.instrumentId,
    characteristicId: ids.specificationId,
    ruleSetId: rules.id,
    kind: "attribute",
    observations: [
      { part: "A", appraiser: "X", trial: 1, reference: "OK", result: "OK" },
      { part: "B", appraiser: "X", trial: 1, reference: "KO", result: "KO" },
    ],
  });
  await reviewMsaStudy(db, quality, {
    id: study.id,
    decision: "approved",
    comment: "Étude fictive vérifiée",
    confirmed: true,
  });
  await verifyControlPlanLine(db, admin, {
    revisionId: planId,
    lineId: line.id,
    instrumentId: ids.instrumentId,
    workstationId: ids.workstationId,
  });
  const series = { characteristicId: ids.specificationId, instrumentId: ids.instrumentId };
  const firstMeasurementAt = Date.now() + 1000;
  for (const [index, value] of [1.98, 2.02, 2, 2.03, 2.04, 2.01].entries()) {
    await ingestMeasurement(db, quality, {
      ...series,
      value,
      unit: "mm",
      precision: 0.01,
      lot: "MEGA-LOT-FICTIF",
      measuredAt: new Date(firstMeasurementAt + index * 1000),
      clientMutationId: `mega-recette-${index}`,
    });
  }
  const chart = await createSpcRuleSet(db, quality, {
    code: "MEGA-SPC",
    version: 1,
    chartKind: "xbar_s",
    validated: false,
    constants: { c4: 0.8, subgroupSize: 3, sigmaMultiplier: 0.1 },
    rules: [{ id: "mega-limites", kind: "beyond_limits", params: {} }],
  });
  await evaluateChart(db, quality, { ...series, ruleSetId: chart.id });
  const capability = await recordCapabilityStudy(db, quality, { ...series, d2: 1.128 });
  const prepared = await prepareDraftControlPlanPackage(db, quality, planId, ids.workstationId);
  if (prepared.publishable || prepared.controls[0]?.capability?.studyId !== capability.id) {
    throw new Error("Preuve SPC du paquet de préparation incorrecte");
  }

  const ppap = await createPpapProfile(db, quality, {
    code: "MEGA-PPAP-18",
    name: "Profil fictif MEGA",
    version: 1,
    elements: DEFAULT_PPAP_DEMO_PROFILE.elements.map((item) =>
      item.code === "dimensional_results"
        ? { ...item, sourceKind: "manual", sourceSelector: undefined }
        : item,
    ),
    levels: [
      {
        level: 1,
        label: "Niveau fictif de recette",
        requiredElementCodes: [
          "design_records",
          "pfmea",
          "msa_studies",
          "dimensional_results",
          "psw",
        ],
      },
    ],
  });
  const evidence = Buffer.from("Contrôle fictif. Lot MEGA-LOT-FICTIF.\n", "utf8");
  const file = await uploadProjectAttachment(
    db,
    admin,
    { projectId: ids.projectId, productRevisionId: ids.revisionId, kind: "other" },
    {
      name: "mega-resultats-dimensionnels.txt",
      mimeType: "text/plain",
      sizeBytes: evidence.length,
      bytes: evidence,
    },
  );
  const dossier = await createPpapSubmission(db, quality, {
    projectId: ids.projectId,
    productRevisionId: ids.revisionId,
    code: "MEGA-PPAP-RECETTE",
    level: 1,
    profileId: ppap.profileId,
  });
  const detail = await getPpapSubmission(db, quality, dossier.id);
  const mandatoryMissing = detail.items.filter(
    (item) => item.required && item.status !== "available" && item.requirementCode !== "psw",
  );
  if (
    mandatoryMissing.length !== 1 ||
    mandatoryMissing[0]?.requirementCode !== "dimensional_results"
  ) {
    throw new Error("Justificatifs obligatoires inattendus dans le PPAP de recette");
  }
  return {
    ...ids,
    pfmeaId: pfmea.id,
    planId,
    studyId: study.id,
    calibrationId: calibration.id,
    capabilityId: capability.id,
    dossierId: dossier.id,
    attachmentId: file.id,
  };
}

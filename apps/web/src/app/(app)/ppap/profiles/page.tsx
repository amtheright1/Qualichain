import { DEFAULT_PPAP_DEMO_PROFILE } from "@qualichain/db/demo";
import {
  ppapElementRequirements,
  ppapLevelRequirements,
  ppapLevelRules,
} from "@qualichain/db/schema";
import { hasPermission } from "@qualichain/domain";
import { asc, eq } from "drizzle-orm";
import Link from "next/link";
import { AccessDenied, Alert, Badge, Card, EmptyState, PageHeader } from "@/components/ui";
import { createTranslator, getLocale } from "@/lib/i18n";
import { translateDynamic } from "@/lib/i18n/dictionaries";
import { customerRules } from "@/server/customer-rules";
import { listPpapProfiles } from "@/server/ppap-services";
import { requireRequestContext } from "@/server/session";
import { type PpapField, PpapForm } from "../ppap-form";

export default async function PpapProfilesPage() {
  const { db, actor } = await requireRequestContext();
  const locale = await getLocale();
  const t = createTranslator(locale);
  if (!hasPermission(actor.role, "ppap:read"))
    return (
      <AccessDenied
        title={t("common.forbiddenTitle")}
        body={t("common.forbiddenBody")}
        backLabel={t("common.backToDashboard")}
      />
    );

  const [profiles, elements, levelRules, levelRequirements] = await Promise.all([
    listPpapProfiles(db, actor),
    db
      .select()
      .from(ppapElementRequirements)
      .where(eq(ppapElementRequirements.tenantId, actor.tenantId))
      .orderBy(asc(ppapElementRequirements.sequence)),
    db
      .select()
      .from(ppapLevelRules)
      .where(eq(ppapLevelRules.tenantId, actor.tenantId))
      .orderBy(asc(ppapLevelRules.level)),
    db
      .select()
      .from(ppapLevelRequirements)
      .where(eq(ppapLevelRequirements.tenantId, actor.tenantId)),
  ]);

  const elementCodeById = new Map(elements.map((element) => [element.id, element.code]));
  const canManage = hasPermission(actor.role, "ppap:manage");
  const requirements = await customerRules(db, actor, "ppap");
  const fields: PpapField[] = [
    {
      name: "requirementId",
      label: locale === "fr" ? "Exigence client versionnée" : "Versioned customer requirement",
      type: "select",
      options: requirements,
    },
    {
      name: "code",
      label: translateDynamic(locale, "ppap.profileCode"),
      required: true,
      placeholder: "DEMO-PPAP-18",
    },
    { name: "name", label: translateDynamic(locale, "ppap.profileName"), required: true },
    {
      name: "version",
      label: translateDynamic(locale, "ppap.profileVersion"),
      type: "number",
      min: 1,
      step: "1",
      value: "1",
      required: true,
    },
    ...Array.from({ length: 5 }, (_, index) => index + 1).flatMap((level) => [
      {
        name: `levelLabel${level}`,
        label: translateDynamic(locale, "ppap.levelLabel", { number: level }),
        help: level === 1 ? translateDynamic(locale, "ppap.levelHelp") : undefined,
      },
      {
        name: `levelCodes${level}`,
        label: translateDynamic(locale, "ppap.levelCodes", { number: level }),
        help: level === 1 ? translateDynamic(locale, "ppap.levelCodesHelp") : undefined,
        placeholder: "design_records, pfmea, psw",
      },
    ]),
  ];

  return (
    <>
      <PageHeader
        title={translateDynamic(locale, "ppap.profilesTitle")}
        subtitle={translateDynamic(locale, "ppap.profilesSubtitle")}
        actions={
          <Link href="/ppap" className="btn btn-secondary">
            {translateDynamic(locale, "ppap.back")}
          </Link>
        }
      />
      <Alert tone="warning" title={translateDynamic(locale, "ppap.demoTitle")}>
        {translateDynamic(locale, "ppap.profilesDemoNotice")}
      </Alert>
      <Card
        title={translateDynamic(locale, "ppap.configuredProfiles")}
        description={translateDynamic(locale, "ppap.profilesHelp")}
      >
        {profiles.length ? (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>{translateDynamic(locale, "ppap.profileCode")}</th>
                  <th>{translateDynamic(locale, "ppap.profileName")}</th>
                  <th>{translateDynamic(locale, "ppap.profileVersion")}</th>
                  <th>{translateDynamic(locale, "ppap.elementsCount")}</th>
                  <th>{translateDynamic(locale, "ppap.configuredLevels")}</th>
                </tr>
              </thead>
              <tbody>
                {profiles.map((profile) => {
                  const profileElements = elements.filter(
                    (element) => element.profileId === profile.id,
                  );
                  const profileLevels = levelRules.filter(
                    (level) => level.profileId === profile.id,
                  );
                  return (
                    <tr key={profile.id}>
                      <td>
                        <code className="inline-code">{profile.code}</code>{" "}
                        {profile.demo ? (
                          <Badge tone="tone-amber">
                            {translateDynamic(locale, "ppap.demoBadge")}
                          </Badge>
                        ) : null}
                      </td>
                      <td>
                        {profile.name} ·{" "}
                        {requirements.find((r) => r.id === profile.requirementId)?.label}
                      </td>
                      <td>v{profile.version}</td>
                      <td>{profileElements.length}</td>
                      <td>
                        {profileLevels.length ? (
                          <div className="stack">
                            {profileLevels.map((level) => {
                              const codes = levelRequirements
                                .filter((row) => row.levelRuleId === level.id)
                                .map((row) => elementCodeById.get(row.requirementId))
                                .filter((code): code is string => Boolean(code));
                              return (
                                <div key={level.id}>
                                  <strong>
                                    {translateDynamic(locale, "ppap.levelShort", {
                                      number: level.level,
                                    })}
                                  </strong>{" "}
                                  {level.label}
                                  {codes.length ? (
                                    <span className="muted"> · {codes.join(", ")}</span>
                                  ) : null}
                                </div>
                              );
                            })}
                          </div>
                        ) : (
                          translateDynamic(locale, "ppap.noLevels")
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <EmptyState
            title={translateDynamic(locale, "ppap.noProfiles")}
            body={translateDynamic(locale, "ppap.noProfilesHelp")}
          />
        )}
      </Card>
      <Card
        title={translateDynamic(locale, "ppap.newProfile")}
        description={translateDynamic(locale, "ppap.newProfileHelp")}
      >
        <p className="muted">{translateDynamic(locale, "ppap.demoElementsHint")}</p>
        <p>{DEFAULT_PPAP_DEMO_PROFILE.elements.map((element) => element.code).join(", ")}</p>
        {canManage ? (
          <PpapForm
            kind="profile"
            locale={locale}
            label={translateDynamic(locale, "ppap.createProfile")}
            fields={fields}
          />
        ) : (
          <p className="muted">{translateDynamic(locale, "ppap.manageForbidden")}</p>
        )}
      </Card>
    </>
  );
}

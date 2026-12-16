import { hasPermission } from "@qualichain/domain";
import Link from "next/link";
import { AccessDenied, Card, PageHeader } from "@/components/ui";
import { createTranslator, getLocale } from "@/lib/i18n";
import {
  listFmeaLibraries,
  listFmeaLibraryItems,
  listFmeaRatingProfiles,
} from "@/server/fmea-services";
import { requireRequestContext } from "@/server/session";
import { FmeaForm } from "../forms";

export default async function FmeaCatalogPage() {
  const { db, actor } = await requireRequestContext();
  const locale = await getLocale(),
    t = createTranslator(locale);
  if (!hasPermission(actor.role, "fmea:read"))
    return (
      <AccessDenied
        title={t("common.forbiddenTitle")}
        body={t("common.forbiddenBody")}
        backLabel={t("common.backToDashboard")}
      />
    );
  const [profiles, libraries] = await Promise.all([
    listFmeaRatingProfiles(db, actor),
    listFmeaLibraries(db, actor),
  ]);
  const items = await Promise.all(
    libraries.map(async (library) => ({
      library,
      rows: await listFmeaLibraryItems(db, actor, library.id),
    })),
  );
  const admin = actor.role === "admin_client";
  return (
    <>
      <PageHeader
        title={t("fmea.catalog")}
        subtitle={t("fmea.catalogHelp")}
        actions={
          <Link href="/fmea" className="btn btn-secondary">
            {t("fmea.back")}
          </Link>
        }
      />
      <Card title={t("fmea.profiles")}>
        {profiles.map((profile) => (
          <div key={profile.id}>
            <h3>
              {profile.code} v{profile.version} — {profile.name}{" "}
              {profile.isDemo ? `(${t("fmea.demo")})` : ""}
            </h3>
            <p>
              {t("fmea.range")}: {profile.scaleMin}–{profile.scaleMax} · {t("fmea.criteria")}:{" "}
              {profile.scales.length} · {t("fmea.rules")}: {profile.rules.length}
            </p>
            {profile.scales.map((scale) => (
              <p key={scale.id}>
                {scale.parameter.toUpperCase()} {scale.level}: {scale.label} {scale.criteria ?? ""}
              </p>
            ))}
            {profile.rules.map((rule) => (
              <p key={rule.id}>
                S {rule.severityMin}–{rule.severityMax} · O {rule.occurrenceMin}–
                {rule.occurrenceMax} · D {rule.detectionMin}–{rule.detectionMax}:{" "}
                {rule.actionPriority}
              </p>
            ))}
          </div>
        ))}
      </Card>
      {admin ? (
        <Card title={t("fmea.newProfile")} description={t("fmea.profileHelp")}>
          <FmeaForm
            kind="profile"
            locale={locale}
            label={t("common.create")}
            fields={[
              { name: "code", label: t("fmea.code"), required: true },
              { name: "name", label: t("fmea.name"), required: true },
              {
                name: "version",
                label: t("fmea.version"),
                type: "number",
                min: 1,
                max: 99,
                value: "1",
                required: true,
              },
              {
                name: "scaleMin",
                label: t("fmea.minimum"),
                type: "number",
                min: 1,
                max: 10,
                value: "1",
                required: true,
              },
              {
                name: "scaleMax",
                label: t("fmea.maximum"),
                type: "number",
                min: 1,
                max: 10,
                value: "10",
                required: true,
              },
              {
                name: "showRpn",
                label: "RPN",
                type: "select",
                value: "yes",
                options: [
                  { id: "yes", label: locale === "fr" ? "Afficher" : "Show" },
                  { id: "no", label: locale === "fr" ? "Masquer" : "Hide" },
                ],
              },
              { name: "scales", label: t("fmea.scalesJson"), type: "textarea", value: "[]" },
              { name: "apRules", label: t("fmea.rulesJson"), type: "textarea", value: "[]" },
            ]}
          />
        </Card>
      ) : null}
      <Card title={t("fmea.library")}>
        {items.map(({ library, rows }) => (
          <div key={library.id}>
            <h3>
              {library.code} — {library.name} · {library.processFamily ?? "—"}
            </h3>
            {rows.map((item) => (
              <p key={item.id}>
                {item.itemType === "cause" ? t("fmea.cause") : t("fmea.mode")}: {item.text}
              </p>
            ))}
            {admin ? (
              <FmeaForm
                kind="item"
                hidden={{ libraryId: library.id }}
                locale={locale}
                label={t("common.create")}
                fields={[
                  {
                    name: "itemType",
                    label: t("fmea.type"),
                    type: "select",
                    required: true,
                    options: [
                      { id: "cause", label: t("fmea.cause") },
                      { id: "failure_mode", label: t("fmea.mode") },
                    ],
                  },
                  { name: "text", label: t("fmea.text"), required: true },
                ]}
              />
            ) : null}
          </div>
        ))}
      </Card>
      {admin ? (
        <Card title={t("fmea.newLibrary")}>
          <FmeaForm
            kind="library"
            locale={locale}
            label={t("common.create")}
            fields={[
              { name: "code", label: t("fmea.code"), required: true },
              { name: "name", label: t("fmea.name"), required: true },
              { name: "processFamily", label: t("fmea.family") },
            ]}
          />
        </Card>
      ) : null}
    </>
  );
}

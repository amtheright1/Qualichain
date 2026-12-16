import Link from "next/link";
import { IndustrialForm, IndustrialPanel } from "@/components/industrial-form";
import { AccessDenied, Badge, PageHeader } from "@/components/ui";
import { createTranslator, getLocale } from "@/lib/i18n";
import { industrialLabels } from "@/lib/industrial-reference-labels";
import type { ReferenceQuery } from "@/lib/reference-workspace";
import { listIndustrialParties } from "@/server/industrial-catalogue";
import { hasOrganizationReferencePermission } from "@/server/industrial-reference";
import { requireRequestContext } from "@/server/session";
import { IndustrialTable, ReferenceBreadcrumb } from "../industrial-ui";
import { partyFields } from "./party-fields";

export default async function PartiesPage({
  searchParams,
}: {
  searchParams: Promise<ReferenceQuery>;
}) {
  const { actor, db } = await requireRequestContext();
  const locale = await getLocale();
  const tr = industrialLabels(locale);
  const t = createTranslator(locale);
  if (!hasOrganizationReferencePermission(actor, "reference:read"))
    return (
      <AccessDenied
        title={t("common.forbiddenTitle")}
        body={t("common.forbiddenBody")}
        backLabel={t("common.backToDashboard")}
      />
    );
  const parties = await listIndustrialParties(db, actor);
  const fr = locale === "fr";
  const canAdd = hasOrganizationReferencePermission(actor, "reference:define");
  const addActions = canAdd ? (
    <div className="toolbar partner-actions">
      {(["customer", "supplier"] as const).map((kind) => {
        const label =
          kind === "customer"
            ? fr
              ? "Ajouter un client"
              : "Add customer"
            : fr
              ? "Ajouter un fournisseur"
              : "Add supplier";
        return (
          <IndustrialPanel key={kind} title={label} locale={locale}>
            <IndustrialForm
              operation="party"
              locale={locale}
              fields={partyFields(locale).filter((f) => f.name !== "kind")}
              hidden={{ kind }}
              submitLabel={label}
            />
          </IndustrialPanel>
        );
      })}
    </div>
  ) : null;
  return (
    <>
      <ReferenceBreadcrumb locale={locale} items={[{ label: tr("parties") }]} />
      <PageHeader
        title={tr("parties")}
        actions={addActions}
        subtitle={
          canAdd
            ? fr
              ? "Créez une fiche ou ouvrez un code pour modifier ses informations."
              : "Create a record or open its code to edit details."
            : fr
              ? "Consultation seule. La création nécessite le droit de définition du référentiel dans l’organisation."
              : "Read only. Creating partners requires the organization permission to define shared records."
        }
      />
      <IndustrialTable
        locale={locale}
        path="/reference/parties"
        query={await searchParams}
        statusFilter
        filterLabel={fr ? "Type de partenaire" : "Partner type"}
        emptyAction={addActions}
        columns={[
          { key: "code", label: tr("code") },
          { key: "name", label: tr("companyName") },
          { key: "kind", label: fr ? "Partenaire" : "Partner" },
          { key: "country", label: tr("country") },
          { key: "status", label: tr("status") },
        ]}
        filters={[
          { value: "customer", label: tr("customer") },
          { value: "supplier", label: tr("supplier") },
        ]}
        rows={parties.map((party) => ({
          id: party.id,
          sort: party.code,
          search: `${party.code} ${party.name} ${party.externalReference ?? ""}`,
          filter: party.kind,
          status: party.status,
          cells: {
            code: (
              <Link className="link" href={`/reference/parties/${party.id}`}>
                {party.code}
              </Link>
            ),
            name: party.name,
            kind: tr(party.kind),
            country: party.country ?? "—",
            status: <Badge>{tr(party.status)}</Badge>,
          },
        }))}
      />
    </>
  );
}

import { notFound } from "next/navigation";
import { IndustrialForm, IndustrialPanel } from "@/components/industrial-form";
import { Badge, Card, EmptyState, PageHeader } from "@/components/ui";
import { formatDateTime } from "@/lib/format";
import { getLocale } from "@/lib/i18n";
import { industrialLabels } from "@/lib/industrial-reference-labels";
import { UUID_PATTERN } from "@/lib/reference-workspace";
import { getIndustrialParty } from "@/server/industrial-catalogue";
import { hasOrganizationReferencePermission } from "@/server/industrial-reference";
import { requireRequestContext } from "@/server/session";
import { ReferenceBreadcrumb } from "../../industrial-ui";
import { partyFields } from "../party-fields";

export default async function PartyPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { db, actor } = await requireRequestContext();
  if (!UUID_PATTERN.test(id) || !hasOrganizationReferencePermission(actor, "reference:read"))
    notFound();
  const result = await getIndustrialParty(db, actor, id);
  if (!result) notFound();
  const { party, requirements } = result;
  const locale = await getLocale();
  const tr = industrialLabels(locale);
  const define =
    party.status === "active" && hasOrganizationReferencePermission(actor, "reference:define");
  const archive =
    party.status === "active" && hasOrganizationReferencePermission(actor, "reference:archive");
  const hidden = {
    id,
    kind: party.kind,
    code: party.code,
    expectedUpdatedAt: party.updatedAt.toISOString(),
  };
  const profile = partyFields(locale, party);
  return (
    <>
      <ReferenceBreadcrumb
        locale={locale}
        items={[{ label: tr("parties"), href: "/reference/parties" }, { label: party.code }]}
      />
      <PageHeader
        title={party.name}
        eyebrow={`${party.code} · ${tr(party.kind)}`}
        actions={
          <div className="industrial-toolbar">
            {define && (
              <IndustrialPanel title={tr("editParty")} locale={locale}>
                <IndustrialForm
                  operation="party"
                  locale={locale}
                  hidden={hidden}
                  fields={profile}
                />
              </IndustrialPanel>
            )}
            {archive && (
              <IndustrialPanel title={tr("archiveParty")} locale={locale}>
                <IndustrialForm
                  operation="partyArchive"
                  locale={locale}
                  hidden={hidden}
                  destructive
                  fields={[{ name: "reason", label: tr("reason"), required: true }]}
                />
              </IndustrialPanel>
            )}
          </div>
        }
      />
      <div className="stack">
        <Card title={tr("articleDetails")} actions={<Badge>{tr(party.status)}</Badge>}>
          <dl className="detail-list">
            {profile
              .filter((field) => field.name !== "name" && field.initial)
              .map((field) => (
                <div key={field.name}>
                  <dt>{field.label}</dt>
                  <dd>{field.initial}</dd>
                </div>
              ))}
          </dl>
        </Card>
        {party.kind === "customer" && (
          <Card
            title={tr("customerRequirements")}
            actions={
              define && (
                <IndustrialPanel title={tr("newRequirement")} locale={locale}>
                  <IndustrialForm
                    operation="customerRequirement"
                    locale={locale}
                    hidden={{ customerId: id }}
                    fields={[
                      { name: "code", label: tr("code"), required: true },
                      {
                        name: "expectedVersion",
                        label: tr("currentVersion"),
                        type: "number",
                        initial: "0",
                        required: true,
                        min: "0",
                      },
                      {
                        name: "module",
                        label: tr("module"),
                        type: "select",
                        initial: "general",
                        required: true,
                        options: (
                          [
                            "general",
                            "special",
                            "apqp",
                            "fmea",
                            "control_plan",
                            "msa",
                            "spc",
                            "ppap",
                          ] as const
                        ).map((value) => ({ value, label: tr(value) })),
                      },
                      { name: "title", label: tr("designation"), required: true },
                      {
                        name: "content",
                        label: tr("requirementText"),
                        type: "textarea",
                        required: true,
                      },
                      { name: "sourceReference", label: tr("source") },
                    ]}
                  />
                </IndustrialPanel>
              )
            }
          >
            {requirements.length ? (
              <ul className="reference-list">
                {requirements.map((item) => (
                  <li className="reference-item" key={item.id}>
                    <strong>
                      {item.code} · V{item.version} · {item.title}
                    </strong>{" "}
                    <Badge>{tr(item.module)}</Badge>
                    <p>{item.content}</p>
                    <small className="muted">
                      {formatDateTime(locale, item.createdAt)}
                      {item.sourceReference && ` · ${item.sourceReference}`}
                    </small>
                  </li>
                ))}
              </ul>
            ) : (
              <EmptyState title={tr("noRows")} />
            )}
          </Card>
        )}
      </div>
    </>
  );
}

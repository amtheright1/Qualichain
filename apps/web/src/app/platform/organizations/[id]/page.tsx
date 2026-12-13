import { auditEvents, tenants, users } from "@qualichain/db/schema";
import { formUuid } from "@qualichain/validation";
import { eq } from "drizzle-orm";
import { notFound } from "next/navigation";
import { platformOrganizationAction } from "@/actions/account-governance";
import { Field, SelectField } from "@/components/governance-fields";
import { GovernanceForm } from "@/components/governance-form";
import { formatDateTime } from "@/lib/format";
import { organizationDecisions } from "@/lib/platform-transitions";
import styles from "../../platform.module.css";
import { getPlatformView, PlatformHistory, statusLabel } from "../../platform-view";

export default async function OrganizationDetail({ params }: { params: Promise<{ id: string }> }) {
  const [{ db, fr, locale }, { id }] = await Promise.all([getPlatformView(), params]);
  if (!formUuid.safeParse(id).success) notFound();
  const [row] = await db
    .select({ org: tenants, requester: users.displayName, email: users.email })
    .from(tenants)
    .leftJoin(users, eq(users.id, tenants.requestedBy))
    .where(eq(tenants.id, id));
  if (!row) notFound();
  const { org } = row;
  const decisions = organizationDecisions(org);
  const labels = {
    activate: ["Activer", "Activate"],
    reject: ["Refuser", "Decline"],
    reconsider: ["Réexaminer", "Reopen review"],
    suspend: ["Suspendre", "Suspend"],
    reactivate: ["Réactiver", "Reactivate"],
    archive: ["Archiver", "Archive"],
    restore: ["Restaurer", "Restore"],
    resend: ["Renvoyer la vérification", "Resend verification"],
  } as const;
  return (
    <>
      <h1>{org.name}</h1>
      <section className={styles.panel}>
        <h2>{fr ? "Fiche organisation" : "Organization details"}</h2>
        <div>
          <span className={styles.badge}>{statusLabel(org.status, fr)}</span>
        </div>
        <dl className="form-grid">
          {[
            [fr ? "Demandeur" : "Requester", row.requester],
            ["E-mail", row.email],
            [fr ? "Coordonnées" : "Contact", org.profile.contactEmail],
            [
              fr ? "Vérification e-mail" : "Email verification",
              org.verifiedAt
                ? formatDateTime(locale, org.verifiedAt)
                : fr
                  ? "En attente"
                  : "Pending",
            ],
            [fr ? "Date de création" : "Created", formatDateTime(locale, org.createdAt)],
            [fr ? "Secteur" : "Industry", org.profile.sector],
            [
              fr ? "Pays / ville" : "Country / city",
              [org.profile.country, org.profile.city].filter(Boolean).join(" · "),
            ],
            [fr ? "Site web" : "Website", org.profile.website],
          ].map(([label, value]) => (
            <div key={label}>
              <dt>
                <strong>{label}</strong>
              </dt>
              <dd>{value || "—"}</dd>
            </div>
          ))}
        </dl>
      </section>
      {!!decisions.length && (
        <section className={styles.panel}>
          <h2>{fr ? "Décision administrative" : "Administrative decision"}</h2>
          <GovernanceForm
            locale={locale}
            action={platformOrganizationAction}
            label={fr ? "Appliquer la décision" : "Apply decision"}
            confirm={
              fr
                ? "Confirmer cette décision administrative ?"
                : "Confirm this administrative decision?"
            }
          >
            <input type="hidden" name="tenantId" value={org.id} />
            <SelectField
              name="transition"
              label={fr ? "Décision" : "Decision"}
              choices={decisions.map((value) => [value, labels[value][fr ? 0 : 1]] as const)}
            />
            <Field name="reason" label={fr ? "Motif" : "Reason"} required maxLength={500} />
          </GovernanceForm>
        </section>
      )}
      <section className={styles.panel}>
        <h2>{fr ? "Historique des décisions" : "Decision history"}</h2>
        <PlatformHistory conditions={[eq(auditEvents.tenantId, id)]} limit={50} />
      </section>
    </>
  );
}

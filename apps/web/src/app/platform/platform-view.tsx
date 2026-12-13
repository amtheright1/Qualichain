import { auditEvents, type OrganizationStatus, tenants, users } from "@qualichain/db/schema";
import { and, asc, desc, eq, ilike, isNotNull, isNull, like, or, type SQL } from "drizzle-orm";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { formatDateTime } from "@/lib/format";
import { getLocale } from "@/lib/i18n";
import { getIdentityContext } from "@/server/session";
import styles from "./platform.module.css";

export type Search = Promise<Record<string, string | string[] | undefined>>;
export const PAGE_SIZE = 20;

export async function getPlatformView() {
  const identity = await getIdentityContext();
  if (!identity) redirect("/login");
  if (!identity.user.platformAdmin) notFound();
  const locale = await getLocale();
  return { ...identity, locale, fr: locale === "fr" };
}

export function searchValue(value: string | string[] | undefined, limit = 100) {
  return typeof value === "string" ? value.trim().slice(0, limit) : "";
}

export function pageNumber(value: string | string[] | undefined) {
  const page = Number(searchValue(value));
  return Number.isSafeInteger(page) && page >= 1 && page <= 10000 ? page : 1;
}

export const statuses = ["pending", "active", "rejected", "suspended", "archived"] as const;

export function statusLabel(status: OrganizationStatus, fr: boolean) {
  const labels = {
    pending: ["En attente", "Pending"],
    active: ["Active", "Active"],
    rejected: ["Refusée", "Declined"],
    suspended: ["Suspendue", "Suspended"],
    archived: ["Archivée", "Archived"],
  };
  return labels[status][fr ? 0 : 1];
}

export function Pagination({
  page,
  more,
  filters,
  fr,
}: {
  page: number;
  more: boolean;
  filters: Record<string, string>;
  fr: boolean;
}) {
  const link = (number: number) => `?${new URLSearchParams({ ...filters, page: String(number) })}`;
  if (!more && page === 1) return null;
  return (
    <nav className={styles.pages} aria-label="Pagination">
      {page > 1 && <Link href={link(page - 1)}>{fr ? "Précédente" : "Previous"}</Link>}
      <span>Page {page}</span>
      {more && <Link href={link(page + 1)}>{fr ? "Suivante" : "Next"}</Link>}
    </nav>
  );
}

export async function OrganizationTable({ rows }: { rows: Array<typeof tenants.$inferSelect> }) {
  const { fr, locale } = await getPlatformView();
  if (!rows.length)
    return (
      <p>
        {fr ? "Aucune organisation pour ces critères." : "No organizations match these filters."}
      </p>
    );
  return (
    <div className={styles.table}>
      <table>
        <thead>
          <tr>
            <th>{fr ? "Organisation" : "Organization"}</th>
            <th>{fr ? "Pays et ville" : "Country and city"}</th>
            <th>{fr ? "Statut" : "Status"}</th>
            <th>{fr ? "E-mail vérifié" : "Email verified"}</th>
            <th>{fr ? "Création" : "Created"}</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((org) => (
            <tr key={org.id}>
              <td>
                <Link href={`/platform/organizations/${org.id}`}>{org.name}</Link>
                {org.profile.sector && <small className="field-hint">{org.profile.sector}</small>}
              </td>
              <td>{[org.profile.country, org.profile.city].filter(Boolean).join(" · ") || "—"}</td>
              <td>
                <span className={styles.badge}>{statusLabel(org.status, fr)}</span>
              </td>
              <td>
                {org.verifiedAt
                  ? fr
                    ? "Oui"
                    : "Yes"
                  : org.requestedBy
                    ? fr
                      ? "En attente"
                      : "Pending"
                    : "—"}
              </td>
              <td>{formatDateTime(locale, org.createdAt)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export async function OrganizationDirectory({
  searchParams,
  requests = false,
}: {
  searchParams: Search;
  requests?: boolean;
}) {
  const [{ db, fr }, query] = await Promise.all([getPlatformView(), searchParams]);
  const q = searchValue(query.q);
  const status = statuses.find((value) => value === query.status);
  const order = query.order === "name" ? "name" : "";
  const email = query.email === "verified" || query.email === "pending" ? query.email : "";
  const page = pageNumber(query.page);
  const rows = await db
    .select()
    .from(tenants)
    .where(
      and(
        requests ? isNotNull(tenants.requestedBy) : undefined,
        status ? eq(tenants.status, status) : undefined,
        q ? ilike(tenants.name, `%${q}%`) : undefined,
        email === "verified"
          ? isNotNull(tenants.verifiedAt)
          : email === "pending"
            ? and(isNotNull(tenants.requestedBy), isNull(tenants.verifiedAt))
            : undefined,
      ),
    )
    .orderBy(order ? asc(tenants.name) : desc(tenants.createdAt), tenants.id)
    .limit(PAGE_SIZE + 1)
    .offset((page - 1) * PAGE_SIZE);
  return (
    <>
      <h1>
        {requests
          ? fr
            ? "Demandes d’inscription"
            : "Registration requests"
          : fr
            ? "Organisations"
            : "Organizations"}
      </h1>
      <section className={styles.panel}>
        <form className={styles.filters}>
          <label>
            {fr ? "Rechercher par nom" : "Search by name"}
            <input type="search" name="q" defaultValue={q} maxLength={100} />
          </label>
          <label>
            {fr ? "Statut" : "Status"}
            <select name="status" defaultValue={status ?? ""}>
              <option value="">{fr ? "Tous" : "All"}</option>
              {statuses.map((value) => (
                <option key={value} value={value}>
                  {statusLabel(value, fr)}
                </option>
              ))}
            </select>
          </label>
          <label>
            {fr ? "Vérification e-mail" : "Email verification"}
            <select name="email" defaultValue={email}>
              <option value="">{fr ? "Toutes" : "All"}</option>
              <option value="verified">{fr ? "Vérifiée" : "Verified"}</option>
              <option value="pending">{fr ? "En attente" : "Pending"}</option>
            </select>
          </label>
          <label>
            {fr ? "Tri" : "Sort"}
            <select name="order" defaultValue={order}>
              <option value="">{fr ? "Récentes" : "Newest"}</option>
              <option value="name">{fr ? "Nom" : "Name"}</option>
            </select>
          </label>
          <button type="submit" className="btn btn-secondary">
            {fr ? "Filtrer" : "Filter"}
          </button>
        </form>
        <OrganizationTable rows={rows.slice(0, PAGE_SIZE)} />
        <Pagination
          page={page}
          more={rows.length > PAGE_SIZE}
          filters={{ q, status: status ?? "", email, order }}
          fr={fr}
        />
      </section>
    </>
  );
}

const actions: Record<string, [string, string]> = {
  activate: ["Organisation activée", "Organization activated"],
  reject: ["Demande refusée", "Request declined"],
  reconsider: ["Demande rouverte", "Request reopened"],
  suspend: ["Organisation suspendue", "Organization suspended"],
  reactivate: ["Organisation réactivée", "Organization reactivated"],
  archive: ["Organisation archivée", "Organization archived"],
  restore: ["Organisation restaurée", "Organization restored"],
  resend: ["Lien de vérification renouvelé", "Verification link renewed"],
  disable: ["Administrateur désactivé", "Administrator disabled"],
  recover: ["Compte administrateur récupéré", "Administrator account recovered"],
  provision: ["Compte administrateur créé", "Administrator account provisioned"],
};

export async function PlatformHistory({
  limit = PAGE_SIZE,
  page = 1,
  conditions = [],
  filters = {},
}: {
  limit?: number;
  page?: number;
  conditions?: (SQL | undefined)[];
  filters?: Record<string, string>;
}) {
  const { db, fr, locale } = await getPlatformView();
  const rows = await db
    .select({ event: auditEvents, name: tenants.name, author: users.displayName })
    .from(auditEvents)
    .leftJoin(tenants, eq(tenants.id, auditEvents.tenantId))
    .leftJoin(users, eq(users.id, auditEvents.actorUserId))
    .where(
      and(
        or(
          like(auditEvents.action, "platform.tenant.%"),
          like(auditEvents.action, "platform.admin.%"),
          eq(auditEvents.action, "platform.account_recovered"),
          eq(auditEvents.action, "platform.account_provisioned"),
        ),
        ...conditions,
      ),
    )
    .orderBy(desc(auditEvents.occurredAt), desc(auditEvents.id))
    .limit(limit + 1)
    .offset((page - 1) * limit);
  if (!rows.length && page === 1)
    return <p>{fr ? "Aucune décision enregistrée." : "No decisions recorded."}</p>;
  return (
    <>
      <div className={styles.table}>
        <table>
          <thead>
            <tr>
              <th>{fr ? "Date et auteur" : "Date and author"}</th>
              <th>Action</th>
              <th>{fr ? "Organisation" : "Organization"}</th>
              <th>{fr ? "Motif" : "Reason"}</th>
            </tr>
          </thead>
          <tbody>
            {rows.slice(0, limit).map(({ event, name, author }) => {
              const key =
                event.action === "platform.account_recovered"
                  ? "recover"
                  : event.action === "platform.account_provisioned"
                    ? "provision"
                    : (event.action.split(".").at(-1) ?? "");
              const from = statuses.find((status) => status === event.metadata.from);
              const to = statuses.find((status) => status === event.metadata.status);
              return (
                <tr key={event.id}>
                  <td>
                    {formatDateTime(locale, event.occurredAt)}
                    <br />
                    {author ?? "—"}
                  </td>
                  <td>
                    <details>
                      <summary>{actions[key]?.[fr ? 0 : 1] ?? event.action}</summary>
                      <code>{event.action}</code>
                      <br />
                      {event.entityId}
                      <br />
                      {from && to ? `${statusLabel(from, fr)} → ${statusLabel(to, fr)}` : null}
                    </details>
                  </td>
                  <td>{name ?? "—"}</td>
                  <td>{typeof event.metadata.reason === "string" ? event.metadata.reason : "—"}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {limit === PAGE_SIZE && (
        <Pagination page={page} more={rows.length > limit} filters={filters} fr={fr} />
      )}
    </>
  );
}

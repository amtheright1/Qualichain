import { auditEvents, tenants } from "@qualichain/db/schema";
import { desc, isNotNull, sql } from "drizzle-orm";
import Link from "next/link";
import styles from "./platform.module.css";
import { getPlatformView, OrganizationTable, PlatformHistory } from "./platform-view";

export default async function PlatformPage() {
  const { db, fr } = await getPlatformView();
  const [counts, months, recent] = await Promise.all([
    db
      .select({
        status: tenants.status,
        verified: sql<boolean>`${tenants.verifiedAt} is not null`,
        count: sql<number>`count(*)::int`,
      })
      .from(tenants)
      .groupBy(tenants.status, sql`${tenants.verifiedAt} is not null`),
    db
      .select({
        month: sql<string>`to_char(date_trunc('month', ${tenants.createdAt} at time zone 'UTC'), 'YYYY-MM')`,
        count: sql<number>`count(*)::int`,
      })
      .from(tenants)
      .where(isNotNull(tenants.requestedBy))
      .groupBy(sql`1`)
      .orderBy(sql`1 desc`)
      .limit(6),
    db
      .select()
      .from(tenants)
      .where(isNotNull(tenants.requestedBy))
      .orderBy(desc(tenants.createdAt))
      .limit(5),
  ]);
  const entries = [
    [fr ? "Organisations" : "Organizations", counts.reduce((sum, row) => sum + row.count, 0)],
    [
      fr ? "Actives" : "Active",
      counts.filter(({ status }) => status === "active").reduce((sum, row) => sum + row.count, 0),
    ],
    [
      fr ? "E-mail à vérifier" : "Email verification pending",
      counts.find(({ status, verified }) => status === "pending" && !verified)?.count ?? 0,
    ],
    [
      fr ? "À approuver" : "Awaiting approval",
      counts.find(({ status, verified }) => status === "pending" && verified)?.count ?? 0,
    ],
    ...(["suspended", "rejected", "archived"] as const).map((status, index) => [
      (fr ? ["Suspendues", "Refusées", "Archivées"] : ["Suspended", "Declined", "Archived"])[index],
      counts.filter((row) => row.status === status).reduce((sum, row) => sum + row.count, 0),
    ]),
  ];
  return (
    <>
      <h1>{fr ? "Vue d’ensemble" : "Overview"}</h1>
      <div className={styles.cards}>
        {entries.map(([label, count]) => (
          <div className={styles.card} key={label}>
            <span>{label}</span>
            <strong>{count}</strong>
          </div>
        ))}
      </div>
      <section className={styles.panel}>
        <h2>{fr ? "Inscriptions par mois" : "Registrations by month"}</h2>
        {months.length ? (
          <div className={styles.chart}>
            {[...months].reverse().map(({ month, count }) => (
              <div className={styles.chartRow} key={month}>
                <span>{month}</span>
                <meter
                  min={0}
                  max={Math.max(...months.map((row) => row.count))}
                  value={count}
                  aria-label={month}
                />
                <strong>{count}</strong>
              </div>
            ))}
          </div>
        ) : (
          <p>{fr ? "Aucune inscription enregistrée." : "No registrations recorded."}</p>
        )}
      </section>
      <section className={styles.panel}>
        <h2>{fr ? "Demandes récentes" : "Recent requests"}</h2>
        <OrganizationTable rows={recent} />
        <Link href="/platform/requests">{fr ? "Consulter les demandes" : "Browse requests"}</Link>
      </section>
      <section className={styles.panel}>
        <h2>{fr ? "Dernières décisions" : "Latest decisions"}</h2>
        <PlatformHistory
          limit={5}
          conditions={[sql`${auditEvents.action} <> 'platform.tenant.resend'`]}
        />
      </section>
    </>
  );
}

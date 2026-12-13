import { auditEvents } from "@qualichain/db/schema";
import { eq, ilike, sql } from "drizzle-orm";
import styles from "../platform.module.css";
import {
  getPlatformView,
  PlatformHistory,
  pageNumber,
  type Search,
  searchValue,
} from "../platform-view";

export default async function PlatformAudit({ searchParams }: { searchParams: Search }) {
  const [{ fr }, query] = await Promise.all([getPlatformView(), searchParams]);
  const q = searchValue(query.q);
  const action = searchValue(query.action);
  const page = pageNumber(query.page);
  return (
    <>
      <h1>{fr ? "Journal d’audit" : "Audit log"}</h1>
      <section className={styles.panel}>
        <form className={styles.filters}>
          <label>
            {fr ? "Rechercher un motif" : "Search reasons"}
            <input type="search" name="q" defaultValue={q} maxLength={100} />
          </label>
          <label>
            Action
            <select name="action" defaultValue={action}>
              <option value="">{fr ? "Toutes" : "All"}</option>
              {[
                ["platform.tenant.activate", "Activation", "Activation"],
                ["platform.tenant.reject", "Refus", "Decline"],
                ["platform.tenant.reconsider", "Réexamen", "Reopen review"],
                ["platform.tenant.suspend", "Suspension", "Suspension"],
                ["platform.tenant.reactivate", "Réactivation", "Reactivation"],
                ["platform.tenant.archive", "Archivage", "Archive"],
                ["platform.tenant.restore", "Restauration", "Restore"],
                [
                  "platform.admin.disable",
                  "Désactivation d’un administrateur",
                  "Administrator disabled",
                ],
              ].map(([value, french, english]) => (
                <option value={value} key={value}>
                  {fr ? french : english}
                </option>
              ))}
            </select>
          </label>
          <button className="btn btn-secondary" type="submit">
            {fr ? "Filtrer" : "Filter"}
          </button>
        </form>
        <PlatformHistory
          page={page}
          filters={{ q, action }}
          conditions={[
            q ? ilike(sql`${auditEvents.metadata}->>'reason'`, `%${q}%`) : undefined,
            action ? eq(auditEvents.action, action) : undefined,
          ]}
        />
      </section>
    </>
  );
}

import { users } from "@qualichain/db/schema";
import { asc, eq } from "drizzle-orm";
import { disablePlatformAdministratorAction } from "@/actions/account-governance";
import { Field } from "@/components/governance-fields";
import { GovernanceForm } from "@/components/governance-form";
import styles from "../platform.module.css";
import { getPlatformView } from "../platform-view";

export default async function AdministratorsPage() {
  const { db, user, fr, locale } = await getPlatformView();
  const admins = await db
    .select({
      id: users.id,
      name: users.displayName,
      email: users.email,
      active: users.isActive,
      verified: users.emailVerified,
    })
    .from(users)
    .where(eq(users.platformAdmin, true))
    .orderBy(asc(users.displayName));
  return (
    <>
      <h1>{fr ? "Administrateurs plateforme" : "Platform administrators"}</h1>
      <section className={styles.panel}>
        <div className={styles.table}>
          <table>
            <thead>
              <tr>
                <th>{fr ? "Compte" : "Account"}</th>
                <th>{fr ? "État" : "Status"}</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody>
              {admins.map((admin) => (
                <tr key={admin.id}>
                  <td>
                    <strong>{admin.name}</strong>
                    <br />
                    {admin.email}
                  </td>
                  <td>
                    {!admin.active
                      ? fr
                        ? "Désactivé"
                        : "Disabled"
                      : !admin.verified
                        ? fr
                          ? "Non vérifié"
                          : "Unverified"
                        : fr
                          ? "Actif"
                          : "Active"}
                  </td>
                  <td>
                    {admin.id !== user.id && admin.active && (
                      <details>
                        <summary>{fr ? "Désactiver" : "Disable"}</summary>
                        <GovernanceForm
                          locale={locale}
                          action={disablePlatformAdministratorAction}
                          label={fr ? "Désactiver le compte" : "Disable account"}
                          confirm={
                            fr
                              ? "Désactiver le compte et révoquer ses sessions ?"
                              : "Disable the account and revoke its sessions?"
                          }
                        >
                          <input type="hidden" name="userId" value={admin.id} />
                          <Field
                            name="reason"
                            label={fr ? "Motif" : "Reason"}
                            required
                            maxLength={500}
                          />
                        </GovernanceForm>
                      </details>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p>
          {fr
            ? "Création et récupération depuis la console locale autorisée."
            : "Provisioning and recovery from the authorized local console."}{" "}
          <code>db:platform-admin</code> · <code>db:platform-recover</code>
        </p>
      </section>
    </>
  );
}

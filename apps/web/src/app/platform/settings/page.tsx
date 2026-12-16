import styles from "../platform.module.css";
import { getPlatformView } from "../platform-view";

export default async function PlatformSettings() {
  const { fr } = await getPlatformView();
  const provider = process.env.MAIL_PROVIDER ?? "local";
  return (
    <>
      <h1>{fr ? "Paramètres plateforme" : "Platform settings"}</h1>
      <section className={styles.panel}>
        <dl>
          <dt>
            <strong>{fr ? "Messagerie configurée" : "Configured mail provider"}</strong>
          </dt>
          <dd>
            {["local", "resend", "smtp"].includes(provider)
              ? provider
              : fr
                ? "Configuration invalide"
                : "Invalid configuration"}
          </dd>
          <dt>
            <strong>{fr ? "Validité des invitations" : "Invitation lifetime"}</strong>
          </dt>
          <dd>
            {Number.isInteger(Number(process.env.INVITATION_TTL_HOURS)) &&
            Number(process.env.INVITATION_TTL_HOURS) >= 1 &&
            Number(process.env.INVITATION_TTL_HOURS) <= 168
              ? Number(process.env.INVITATION_TTL_HOURS)
              : 48}{" "}
            h
          </dd>
        </dl>
      </section>
    </>
  );
}

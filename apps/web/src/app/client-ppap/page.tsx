import { getDatabase } from "@qualichain/db/client";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { createTranslator, getLocale } from "@/lib/i18n";
import { closeClient, decideClient, openClient, readClient } from "@/server/ppap-external";
export const metadata = { robots: { index: false, follow: false } };
const name = "qc_ppap";
async function access(data: FormData) {
  "use server";
  const jar = await cookies();
  const { db } = await getDatabase();
  const val = (k: string) => String(data.get(k) ?? "").trim();
  try {
    if (data.has("code")) {
      const key = await openClient(db, val("email"), val("code"));
      jar.set(name, key, {
        httpOnly: true,
        sameSite: "strict",
        secure: process.env.NODE_ENV === "production",
        path: "/client-ppap",
        maxAge: 3600,
      });
    } else if (data.has("logout")) {
      await closeClient(db, jar.get(name)?.value ?? "");
      jar.set(name, "", { path: "/client-ppap", maxAge: 0 });
    } else await decideClient(db, jar.get(name)?.value ?? "", val("decision"), val("comment"));
  } catch {
    redirect("/client-ppap?error=1");
  }
  redirect("/client-ppap");
}
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  const locale = await getLocale(),
    fr = locale === "fr",
    t = createTranslator(locale);
  const key = (await cookies()).get(name)?.value;
  const info = key ? await readClient((await getDatabase()).db, key).catch(() => null) : null;
  const choices = ["acknowledged", "changes_requested", "rejected"] as const;
  return (
    <main className="card" style={{ maxWidth: 640, margin: "5vh auto", padding: 28 }}>
      <h1>QualiChain · PPAP</h1>
      {((await searchParams).error || (key && !info)) && (
        <p role="alert">
          {fr
            ? "Accès expiré, révoqué ou saisie invalide."
            : "Expired or revoked access, or invalid input."}
        </p>
      )}
      {!info ? (
        <form className="form" action={access}>
          <label className="field">
            E-mail
            <input type="email" name="email" required />
          </label>
          <label className="field">
            {fr ? "Code à usage unique" : "Single-use code"}
            <input name="code" type="password" required autoComplete="one-time-code" />
          </label>
          <button className="btn btn-primary" type="submit">
            {fr ? "Ouvrir le dossier" : "Open dossier"}
          </button>
        </form>
      ) : (
        <>
          <h2>{info.code}</h2>
          <p>
            {fr
              ? "PSW applicatif. Admissibilité industrielle non évaluée."
              : "Application PSW. Industrial admissibility not assessed."}
          </p>
          <a className="btn btn-secondary" href="/client-ppap/archive">
            {fr ? "Télécharger le dossier ZIP" : "Download ZIP dossier"}
          </a>
          {info.decision ? (
            <p>
              {t(`ppap.external.${info.decision}` as Parameters<typeof t>[0])} · {info.comment}
            </p>
          ) : (
            <form className="form" action={access}>
              <label className="field">
                {fr ? "Décision définitive" : "Final decision"}
                <select name="decision" required defaultValue="">
                  <option value="">—</option>
                  {choices.map((c) => (
                    <option value={c} key={c}>
                      {t(`ppap.external.${c}`)}
                    </option>
                  ))}
                </select>
              </label>
              <label className="field">
                {fr ? "Commentaire" : "Comment"}
                <textarea name="comment" required maxLength={2000} />
              </label>
              <button className="btn btn-primary" type="submit">
                {fr ? "Envoyer la décision" : "Send decision"}
              </button>
            </form>
          )}
          <form action={access}>
            <button name="logout" type="submit">
              {fr ? "Se déconnecter" : "Sign out"}
            </button>
          </form>
        </>
      )}
    </main>
  );
}

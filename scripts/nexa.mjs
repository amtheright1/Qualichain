import { spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { existsSync, lstatSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseEnv } from "node:util";

const root = fileURLToPath(new URL("../", import.meta.url));
const web = join(root, "apps", "web");
const data = join(root, ".data");
const active = join(data, "nexa-video.local");
const fresh = process.argv.includes("--reset") || !existsSync(active);
const name = fresh
  ? `nexa-video-${randomBytes(6).toString("hex")}`
  : readFileSync(active, "utf8").trim();
if (!/^nexa-video-[a-f0-9]{12}$/.test(name)) throw Error("Nom de démo invalide.");
const dir = join(data, name);
const env = {
  ...process.env,
  QUALICHAIN_DB: "pglite",
  MAIL_PROVIDER: "local",
  MAIL_LOCAL_DIR: join(dir, "mail"),
  PGLITE_DATA_DIR: join(dir, "pglite"),
  ATTACHMENT_STORAGE_DIR: join(dir, "fichiers"),
  NEXT_ISOLATED_BUILD: "nexa",
  APP_PUBLIC_URL: "http://localhost:3130",
  DATABASE_URL: "",
  NEXT_TELEMETRY_DISABLED: "1",
};
delete env.NODE_ENV;
function run(args, cwd = root) {
  const p = spawnSync(process.execPath, args, { cwd, env, stdio: "inherit" });
  if (p.error) throw p.error;
  if (p.status !== 0) process.exit(p.status ?? 1);
}
mkdirSync(data, { recursive: true });
if (lstatSync(data).isSymbolicLink()) throw Error("Répertoire de démo indirect.");
if (fresh)
  run([
    "node_modules/tsx/dist/cli.mjs",
    "apps/web/scripts/chantier-02-recette.ts",
    name,
    "--nexa-video",
  ]);
for (const path of [
  dir,
  env.PGLITE_DATA_DIR,
  env.ATTACHMENT_STORAGE_DIR,
  join(dir, "recette.env"),
  join(dir, "acces-fixtures.local.json"),
  join(dir, "parcours.local.json"),
]) {
  if (!existsSync(path) || lstatSync(path).isSymbolicLink())
    throw Error("Jeu NEXA incomplet. Créez une autre démo avec --reset.");
}
const config = parseEnv(readFileSync(join(dir, "recette.env"), "utf8"));
if (
  !/^[a-zA-Z0-9_-]{64}$/.test(config.AUTH_SECRET ?? "") ||
  resolve(root, config.PGLITE_DATA_DIR) !== env.PGLITE_DATA_DIR
)
  throw Error("Vérifiez la configuration NEXA.");
env.AUTH_SECRET = config.AUTH_SECRET;
if (fresh) {
  const tmp = `${active}.${name}`;
  writeFileSync(tmp, name, { flag: "wx", mode: 0o600 });
  renameSync(tmp, active);
}
console.log("NEXA · identifiants privés", join(dir, "acces-fixtures.local.json"));
if (!process.argv.includes("--prepare")) {
  const next = "node_modules/next/dist/bin/next";
  const dev = process.argv.includes("--dev");
  if (
    !dev &&
    (process.argv.includes("--build") || !existsSync(join(web, ".next", "nexa", "BUILD_ID")))
  )
    run([next, "build"], web);
  if (!process.argv.includes("--build-only"))
    run([next, dev ? "dev" : "start", "-H", "127.0.0.1", "-p", "3130"], web);
}

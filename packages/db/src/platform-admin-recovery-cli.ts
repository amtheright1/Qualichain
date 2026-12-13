import { stat } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import {
  listPlatformAdministrators,
  PlatformRecoveryError,
  recoverPlatformAdministrator,
} from "./platform-admin-recovery";
import * as schema from "./schema";

async function main() {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: { "data-dir": { type: "string" }, email: { type: "string" } },
  });
  const [command, id] = positionals;
  const listing = command === "list" && positionals.length === 1 && values.email === undefined;
  const resetting = command === "reset" && positionals.length === 2;
  if (!values["data-dir"] || (!listing && !resetting)) {
    throw new PlatformRecoveryError(
      "Utilisation : db:platform-recover list|reset <identifiant pour reset> --data-dir <base existante> [--email <adresse>]",
    );
  }
  const password = process.env.PLATFORM_ADMIN_RECOVERY_PASSWORD;
  delete process.env.PLATFORM_ADMIN_RECOVERY_PASSWORD;
  if (resetting && !password) {
    throw new PlatformRecoveryError(
      "Saisissez le mot de passe dans PLATFORM_ADMIN_RECOVERY_PASSWORD via une invite masquée.",
    );
  }

  const root = fileURLToPath(new URL("../../../", import.meta.url));
  const directory = path.resolve(root, values["data-dir"]);
  const version = await stat(path.join(directory, "PG_VERSION")).catch(() => null);
  const control = await stat(path.join(directory, "global", "pg_control")).catch(() => null);
  if (!version?.isFile() || !control?.isFile()) {
    throw new PlatformRecoveryError(
      "Le répertoire désigné ne contient pas de base PGlite existante.",
    );
  }

  const client = await PGlite.create({
    dataDir: directory,
    onStdout: () => false,
    onStderr: () => false,
  });
  try {
    const db = drizzle(client, { schema });
    if (listing) {
      console.table(await listPlatformAdministrators(db));
    } else if (id && password) {
      const result = await recoverPlatformAdministrator(db, { id, password, email: values.email });
      console.log(
        `Compte récupéré : ${result.email}. Sessions révoquées : ${result.revokedSessions}.`,
      );
    }
  } finally {
    await client.close();
  }
}

try {
  await main();
} catch (error) {
  console.error(
    error instanceof PlatformRecoveryError
      ? error.message
      : "La récupération a échoué. Vérifiez la commande et l’accès exclusif à la base PGlite existante.",
  );
  process.exitCode = 1;
}

import { existsSync } from "node:fs";
import path from "node:path";
import type { NextConfig } from "next";

function findWorkspaceRoot(start: string): string {
  let current = start;
  for (let depth = 0; depth < 8; depth += 1) {
    if (existsSync(path.join(current, "pnpm-workspace.yaml"))) {
      return current;
    }
    const parent = path.dirname(current);
    if (parent === current) {
      break;
    }
    current = parent;
  }
  return start;
}

// The web app runs with `apps/web` as its working directory. Load the shared
// monorepo environment first so local development uses the same secret and
// database path as the CLI scripts. CI supplies AUTH_SECRET directly.
const workspaceRoot = findWorkspaceRoot(process.cwd());
for (const candidate of [
  path.join(workspaceRoot, ".env"),
  path.join(process.cwd(), ".env.local"),
]) {
  if (existsSync(candidate)) {
    process.loadEnvFile(candidate);
  }
}

const nextConfig: NextConfig = {
  logging: { serverFunctions: false },
  distDir:
    process.env.NEXT_ISOLATED_BUILD === "nexa"
      ? ".next/nexa"
      : process.env.NEXT_ISOLATED_BUILD === "1"
        ? ".next/chantier-01"
        : process.env.NEXT_ISOLATED_BUILD === "2"
          ? ".next/chantier-01-build"
          : ".next",
  async headers() {
    return ["/activate", "/verify-email", "/reset-password"].map((source) => ({
      source,
      headers: [
        { key: "Referrer-Policy", value: "no-referrer" },
        { key: "Cache-Control", value: "no-store" },
        { key: "X-Robots-Tag", value: "noindex, nofollow" },
      ],
    }));
  },
  transpilePackages: [
    "@qualichain/auth",
    "@qualichain/db",
    "@qualichain/domain",
    "@qualichain/validation",
  ],
  serverExternalPackages: ["@electric-sql/pglite", "bcryptjs"],
  experimental: {
    ...(process.env.NEXT_ISOLATED_BUILD === "nexa" ? { cpus: 1 } : {}),
    serverActions: {
      bodySizeLimit: "11mb",
    },
  },
};

export default nextConfig;

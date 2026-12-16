import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";

const { chromium } = createRequire(import.meta.url)("playwright");
const JSZip = createRequire(new URL("../apps/web/package.json", import.meta.url))("jszip");
const name = process.argv[2] ?? readFileSync(".data/nexa-video.local", "utf8").trim();
assert.match(name, /^nexa-video-[a-f0-9]{12}$/);
const root = path.resolve(".data", name);
const base = "http://localhost:3130";
const errors = [];
const accounts = JSON.parse(readFileSync(path.join(root, "acces-fixtures.local.json"), "utf8"));
const fixture = JSON.parse(readFileSync(path.join(root, "parcours.local.json"), "utf8"));
const {
  projectId,
  successorRevisionId,
  changedId,
  planId,
  workstationId,
  pfmeaId,
  dossierId,
  specificationId,
  studyId,
  instrumentId,
  operationId,
  attachmentId,
  routingId,
  restrictedProjectId,
} = fixture;
const dossierRoute = `/ppap/projects/${projectId}/submissions/${dossierId}`;
const exportRoute = `/api/ppap/dossiers/${dossierId}?format=`;
const browser = await chromium.launch({ channel: "msedge", headless: true });
async function use(user, callback, landing = "/dashboard") {
  const ctx = await browser.newContext({ viewport: { width: 1366, height: 768 }, locale: "fr-FR" });
  try {
    const p = await ctx.newPage();
    p.setDefaultTimeout(20000);
    p.on("pageerror", () => errors.push(`exception ${user}`));
    p.on("console", (m) => {
      if (m.type() === "error")
        errors.push(m.text().includes("same key") ? "duplicate key" : `${user} console`);
    });
    p.on("response", (r) => {
      if (r.status() >= 500) errors.push(`${user} HTTP ${r.status()}`);
    });
    const email = `${user}@qualichain.example.test`;
    await p.goto(`${base}/login`);
    assert.equal((await p.locator("main").textContent()).includes("example.test"), false);
    await p.locator("[name=email]").fill(email);
    await p.locator("[name=password]").fill(accounts[email]);
    await p.locator("main button[type=submit]").first().click();
    await p.waitForURL(base + landing);
    await p.locator("main h1").first().waitFor();
    await callback(p);
    console.log("OK", user);
  } finally {
    await ctx.close();
  }
}
async function visit(p, route, pattern) {
  const res = await p.goto(base + route);
  assert.equal(res.status(), 200, route);
  await p.locator("main h1").first().waitFor();
  await p
    .getByText(/^(Chargement|Loading)…$/)
    .first()
    .waitFor({ state: "hidden" });
  await p.locator("main h1").first().waitFor();
  assert.equal(new URL(p.url()).pathname, route.split("?")[0]);
  if (pattern) await p.locator("main").getByText(pattern).first().waitFor();
}
async function checkWidth(p, label) {
  for (const width of [1366, 820, 390]) {
    await p.setViewportSize({ width, height: 800 });
    await p.waitForTimeout(220);
    const w = await p.evaluate(() => document.documentElement.scrollWidth);
    if (w > width + 1) errors.push(`${label} overflow ${width} → ${w}`);
    if (width !== 820) await p.screenshot({ path: path.join(root, `edge-${label}-${width}.png`) });
  }
  await p.setViewportSize({ width: 1366, height: 768 });
}
try {
  await use(
    "nexa-plateforme",
    async (p) => {
      await checkWidth(p, "platform");
      await visit(p, "/platform/organizations", /NEXA Cable Systems/);
    },
    "/platform",
  );
  await use("nexa-admin", async (p) => {
    const values = await p.locator(".portfolio-meter b").allTextContents();
    assert.deepEqual(values.sort(), ["10 %", "100 %", "50 %"]);
    await checkWidth(p, "dashboard");
    await p.locator(".nav-toggle").click();
    assert.equal(await p.locator(".nav-toggle").getAttribute("aria-expanded"), "false");
    await p.locator(".nav-toggle").click();
    for (const route of [
      "users",
      "roles",
      "reference",
      "reference/articles",
      "reference/resources",
      "reference/parties",
      "reference/bom",
      "reference/documents",
      `reference/routings/${routingId}`,
      `reference/revisions/${successorRevisionId}`,
      `reference/characteristics/${changedId}/impact`,
    ]) {
      await visit(p, `/${route}`);
      if (["roles", "reference", "reference/parties"].includes(route))
        await checkWidth(p, route.replaceAll("/", "-"));
    }
    const impacts = await p.locator("main").textContent();
    assert.match(impacts, /NX-DIM/);
    assert.match(impacts, /0[.,]2|2[.,]2/);
    await visit(p, `/apqp/projects/${projectId}`, /NX-EXG-01/);
    assert.match(await p.locator("main").textContent(), /Younes Azmi/);
    assert.match(await p.locator("#technical-reference").textContent(), /SYM-NX/);
  });
  await use("nexa-projet", async (p) => {
    await visit(p, `/apqp/projects/${projectId}`, /porte avant/i);
    await checkWidth(p, "apqp");
    await visit(p, `/fmea/projects/${projectId}/${pfmeaId}?step=2`, /NX-A-PFMEA/);
    await visit(p, `/apqp/projects/${restrictedProjectId}`);
    assert.doesNotMatch(
      await p.locator("main").textContent(),
      /Faisceau électrique de tableau de bord/,
    );
  });
  await use("nexa-qualite", async (p) => {
    assert.equal(await p.locator('nav a[href="/spc"]').count(), 1);
    await visit(p, `/control-plans/projects/${projectId}/revisions/${planId}`, /NX-A-PDS/);
    const pack = await (
      await p.request.get(`${base}/api/control-plan-package/${planId}?workstation=${workstationId}`)
    ).json();
    assert.equal(pack.publishable, false);
    assert.equal(pack.controls[0].operationId, operationId);
    assert.equal(pack.controls[0].specification.id, specificationId);
    assert.equal(pack.controls[0].capability.studyId, fixture.capabilityId);
    for (const id of [studyId, fixture.calibrationId]) assert.ok(JSON.stringify(pack).includes(id));
    await visit(p, `/msa/instruments/${instrumentId}`, /NX-INS/);
    await visit(p, `/msa/studies/${studyId}`, /Revue approuvée/);
    await visit(p, `/spc/characteristics/${specificationId}`, /NX-DIM/);
    await checkWidth(p, "spc");
    for (const [url, magic] of [
      [`/api/control-plan-report/${planId}?format=pdf`, "%PDF-"],
      [`/api/msa/studies/${studyId}?format=xlsx`, "PK"],
      [`/api/spc/capability/${fixture.capabilityId}?format=pdf`, "%PDF-"],
    ]) {
      const res = await p.request.get(base + url);
      assert.equal(res.status(), 200);
      assert.equal((await res.body()).subarray(0, magic.length).toString(), magic);
    }
    await visit(p, dossierRoute, /Admissibilité industrielle non évaluée/);
    const archive = await p.request.get(`${base + exportRoute}zip`);
    assert.equal(archive.status(), 200);
    const zip = await JSZip.loadAsync(await archive.body());
    const manifest = JSON.parse(await zip.file("manifest.json").async("string"));
    assert.equal(manifest.industrialAdmissibility, "not_assessed");
    assert.equal(manifest.items.length, 18);
    const proof = manifest.items.find((i) => i.sourceId === attachmentId).attachment;
    assert.match(await zip.file(proof.file).async("string"), /NX-A-LOT-FICTIF/);
    for (const [lang, title, ext] of [
      ["fr", "Télécharger le dossier en PDF", ".pdf"],
      ["en", "Download dossier as Excel", ".xlsx"],
    ]) {
      await p.context().addCookies([{ name: "qc_locale", value: lang, url: base }]);
      await visit(p, dossierRoute);
      const event = p.waitForEvent("download");
      await p.getByRole("link", { name: title, exact: true }).click();
      const d = await event;
      assert.ok(d.suggestedFilename().endsWith(ext));
      assert.equal(await d.failure(), null);
    }
    for (const route of [
      "/dashboard",
      "/apqp",
      "/fmea",
      "/msa",
      "/spc/alerts",
      "/control-plans",
      "/ppap",
      "/my-work",
    ]) {
      await visit(p, route);
      assert.equal(await p.locator("html").getAttribute("lang"), "en");
    }
  });
  await use("nexa-qualite-tanger", async (p) => {
    await visit(p, "/spc/alerts");
    assert.ok((await p.locator("main tbody tr").count()) > 0);
    await visit(
      p,
      `/ppap/projects/${fixture.pilot.projectId}/submissions/${fixture.pilot.dossierId}`,
    );
    assert.equal(await p.locator('a[href*="format=zip"]').count(), 0);
  });
  await use("nexa-metrologie", async (p) => {
    await visit(p, "/msa", /NX-INS-TNG/);
    assert.doesNotMatch(await p.locator("main").textContent(), /Micromètre numérique K-04/);
  });
  await use("nexa-methodes", async (p) => {
    await visit(p, "/my-work", /Comparer la tolérance/);
    await checkWidth(p, "work");
  });
  await use("nexa-audit", async (p) => {
    await visit(p, "/reference/parties");
    assert.equal(await p.locator(".partner-actions").count(), 0);
  });
  for (const [id, status] of [
    ["nexa-operateur", 403],
    ["atlas-admin", 404],
  ])
    await use(id, async (p) => {
      assert.equal((await p.request.get(`${base + exportRoute}pdf`)).status(), status);
    });
  assert.deepEqual(errors, []);
} finally {
  console.log("Diagnostics", errors);
  await browser.close();
}

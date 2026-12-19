#!/usr/bin/env node
// Tests Flux as npm users get it: packs @terriblywise/flux and create-flux,
// creates a site from each starter outside this repo with the packed
// create-flux, installs the packed Flux, then builds each site at / and
// under /docs/ and loads its pages in the dev server.
//
//   node scripts/test-packaged.mjs [--vite <version>] [--shiki <version>]
//
// --vite and --shiki install those versions in place of the starters'
// ranges, to test the lowest versions Flux supports. KEEP=1 keeps the sites.

import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import { parseArgs } from "node:util";
import { installedVersion, npm, pack, readJson, workFolder } from "./helpers/package.mjs";
import { serve } from "./helpers/server.mjs";
import { build, checkLinks, checkTheLinkCheck, htmlFiles, pageUrl } from "./helpers/site.mjs";

const { values: pinned } = parseArgs({
  options: { vite: { type: "string" }, shiki: { type: "string" } },
});
// The pages each starter builds; the empty starter gets an index.md here.
const TEMPLATES = {
  empty: ["index.html"],
  minimal: ["about.html", "index.html"],
  blog: ["about.html", "blog.html", "blog/demo-page.html", "blog/welcome.html", "index.html"],
};
const BASES = ["/", "/docs/"];

const { work, remove } = await workFolder("flux-packaged-");
try {
  console.log(`Node ${process.version}`);
  await checkTheLinkCheck(work);
  const flux = await pack("packages/flux", work, ["src/index.mjs", "src/index.d.ts", "README.md"]);
  const createFlux = await pack("packages/create-flux", work, [
    "bin/create-flux.mjs",
    "skills/flux/SKILL.md",
    "skills/flux/references/site.md",
    "templates/blog/index.md",
    "README.md",
  ]);
  assert.equal(flux.name, "@terriblywise/flux");
  assert.equal(createFlux.name, "@terriblywise/create-flux");
  for (const [template, pages] of Object.entries(TEMPLATES)) {
    console.log(`\n${template} starter`);
    const site = await create(template, createFlux, flux);
    for (const base of BASES) {
      await buildAndCheck(site, base, pages);
      await serveAndCheck(site, base, pages);
    }
  }
  console.log("\nAll packaged checks passed.");
} finally {
  await remove();
}

async function create(template, createFlux, flux) {
  const name = `site-${template}`;
  const site = path.join(work, name);
  const args = ["create-flux", name, "--yes", "--template", template];
  await npm(["exec", "--yes", `--package=${createFlux.tarball}`, "--", ...args], work);
  const manifest = await readJson(path.join(site, "package.json"));
  assert.ok(manifest.devDependencies[flux.name], "the starter depends on Flux");
  assert.match(manifest.devDependencies.vite, /^\^8\./, "the starter asks for Vite 8");
  // The empty starter has no pages yet: add one, as the quick start does.
  if (template === "empty") await fs.writeFile(path.join(site, "index.md"), "# Hello\n");

  const install = [flux.tarball];
  if (pinned.vite) install.push(`vite@${pinned.vite}`);
  if (pinned.shiki && manifest.devDependencies.shiki) install.push(`shiki@${pinned.shiki}`);
  await npm(["install", "--save-dev", ...install], site);

  const installed = {
    "@terriblywise/flux": await installedVersion(site, "@terriblywise/flux"),
    vite: await installedVersion(site, "vite"),
  };
  if (manifest.devDependencies.shiki) installed.shiki = await installedVersion(site, "shiki");
  assert.equal(installed["@terriblywise/flux"], flux.version, "the packed Flux is installed");
  if (pinned.vite) assert.equal(installed.vite, pinned.vite);
  if (pinned.shiki && installed.shiki) assert.equal(installed.shiki, pinned.shiki);
  const list = Object.entries(installed).map(([pkg, v]) => `${pkg} ${v}`);
  console.log(`  created with ${list.join(", ")}`);
  return site;
}

// Builds the site, checks it has the starter's pages, and checks the links
// in each page.
async function buildAndCheck(site, base, expected) {
  const dist = await build(site, base);
  const pages = await htmlFiles(dist);
  assert.deepEqual(pages, expected, "the build has the starter's pages");
  const links = await checkLinks(dist, pages, base);
  console.log(`  build at ${base}: ${pages.length} pages, ${links} local links, all found`);
}

// Starts the dev server and loads the URL of each page.
async function serveAndCheck(site, base, pages) {
  const server = await serve(site, base);
  try {
    for (const url of pages.map((page) => base + pageUrl(page))) {
      const { status, text } = await server.get(url);
      assert.equal(status, 200, `dev ${url}: ${status}\n${server.output()}`);
      assert.ok(text.includes(`${base}@vite/client`), `dev ${url} has Vite's client`);
    }
    console.log(`  dev at ${base}: ${pages.length} pages served`);
  } finally {
    await server.stop();
  }
}

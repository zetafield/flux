#!/usr/bin/env node
// Tests Flux with other Vite plugins: a plugin should work with a page Flux
// builds exactly as with a hand-written HTML file.
//
// Each integration in test/plugins/<name>/ adds its files and vite.config.js
// to the test site in test/plugins/site/, which has Markdown, HTML and Liquid
// pages, one of them in a folder. The script makes that site outside this
// repo, installs the packed Flux and the plugins at the versions in
// test/plugins/package-lock.json, then builds it at / and under /docs/ and
// serves it in dev, running the integration's checks on each.
//
//   node scripts/test-plugins.mjs [--plugin <name>]... [--latest]
//
// --latest installs the newest versions package.json allows, without the
// lockfile, to catch changes in the plugins. KEEP=1 keeps the sites.

import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import { parseArgs } from "node:util";
import { installedVersion, npm, pack, repo, workFolder } from "./helpers/package.mjs";
import { serve } from "./helpers/server.mjs";
import { attributes, build, checkLinks, htmlFiles, isFile, pageUrl } from "./helpers/site.mjs";

const INTEGRATIONS = {
  tailwind: ["@tailwindcss/vite", "tailwindcss"],
  imagetools: ["vite-imagetools"],
  legacy: ["@vitejs/plugin-legacy"],
  pwa: ["vite-plugin-pwa"],
  html: [],
};
// The pages of test/plugins/site.
const PAGES = ["about.html", "blog/post.html", "index.html"];
const BASES = ["/", "/docs/"];
const tests = path.join(repo, "test", "plugins");

const { values: options } = parseArgs({
  options: { plugin: { type: "string", multiple: true }, latest: { type: "boolean" } },
});
const names = options.plugin ?? Object.keys(INTEGRATIONS);
for (const name of names) assert.ok(name in INTEGRATIONS, `Unknown plugin ${name}`);

const { work, remove } = await workFolder("flux-plugins-");
try {
  console.log(`Node ${process.version}, ${options.latest ? "latest versions" : "locked versions"}`);
  const flux = await pack("packages/flux", work);
  for (const name of names) {
    console.log(`\n${name}`);
    const check = await import(path.join(tests, name, "check.mjs"));
    const site = await create(name, flux);
    const pages = [...PAGES, ...(check.pages ?? [])].sort();
    for (const base of BASES) {
      await checkBuild(check, site, base, pages);
      // Plugins that scan the site, like Tailwind, would see the build's
      // pages too: the next build and dev check start without it.
      await fs.rm(path.join(site, "dist"), { recursive: true });
      await checkDev(check, site, base, pages);
    }
  }
  console.log("\nAll plugin checks passed.");
} finally {
  await remove();
}

// The test site with the integration's files, the plugins and the packed Flux.
async function create(name, flux) {
  const site = path.join(work, name);
  await fs.cp(path.join(tests, "site"), site, { recursive: true });
  await fs.cp(path.join(tests, name, "site"), site, { recursive: true });
  await fs.cp(path.join(tests, "package.json"), path.join(site, "package.json"));
  if (!options.latest) {
    await fs.cp(path.join(tests, "package-lock.json"), path.join(site, "package-lock.json"));
  }
  await npm(["install", "--save-dev", flux.tarball], site);

  assert.equal(await installedVersion(site, "@terriblywise/flux"), flux.version);
  const versions = [];
  for (const pkg of ["vite", ...INTEGRATIONS[name]]) {
    versions.push(`${pkg} ${await installedVersion(site, pkg)}`);
  }
  console.log(`  with ${versions.join(", ")}`);
  return site;
}

async function checkBuild(check, site, base, pages) {
  const dist = await build(site, base);
  assert.deepEqual(await htmlFiles(dist), pages, "the build has the site's pages");
  await checkLinks(dist, pages, base);

  const read = (file, encoding = "utf8") => fs.readFile(path.join(dist, file), encoding);
  const result = await check.build({
    site,
    base,
    pages,
    read,
    html: (page) => read(page),
    exists: (file) => isFile(path.join(dist, file)),
    files: async () =>
      (await fs.readdir(dist, { recursive: true }))
        .map((file) => file.split(path.sep).join("/"))
        .filter((file) => isFile(path.join(dist, file))),
    // The build files a page links to that end with ext, relative to dist.
    linked: (html, ext) =>
      attributes(html)
        .filter((url) => url.startsWith(base) && url.split(/[?#]/)[0].endsWith(ext))
        .map((url) => url.slice(base.length).split(/[?#]/)[0]),
  });
  console.log(`  build at ${base}: ${result}`);
}

async function checkDev(check, site, base, pages) {
  const server = await serve(site, base);
  const changed = new Map();
  try {
    for (const page of pages) {
      const url = base + pageUrl(page);
      const { status, text } = await server.get(url);
      assert.equal(status, 200, `dev ${url}: ${status}\n${server.output()}`);
      assert.ok(text.includes(`${base}@vite/client`), `dev ${url} has Vite's client`);
    }
    let result = `${pages.length} pages served`;
    if (check.dev) {
      result += `; ${await check.dev({
        site,
        server,
        base,
        pages,
        pageUrl,
        // Changes a site file, until the end of this dev check.
        async write(file, content) {
          const full = path.join(site, file);
          if (!changed.has(full)) changed.set(full, await fs.readFile(full, "utf8"));
          await fs.writeFile(full, content);
        },
      })}`;
    }
    console.log(`  dev at ${base}: ${result}`);
  } finally {
    await server.stop();
    for (const [file, content] of changed) await fs.writeFile(file, content);
  }
}

#!/usr/bin/env node
// Tests Flux as npm users get it: packs @zetafield/flux and create-flux,
// creates a site from each starter outside this repo with the packed
// create-flux, installs the packed Flux, then builds each site at / and
// under /docs/ and loads its pages in the dev server.
//
//   node scripts/test-packaged.mjs [--vite <version>] [--shiki <version>]
//
// --vite and --shiki install those versions in place of the starters'
// ranges, to test the lowest versions Flux supports. KEEP=1 keeps the sites.

import assert from "node:assert/strict";
import { execFile, spawn } from "node:child_process";
import { statSync } from "node:fs";
import fs from "node:fs/promises";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs, promisify } from "node:util";

const run = promisify(execFile);
const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const { values: pinned } = parseArgs({
  options: { vite: { type: "string" }, shiki: { type: "string" } },
});
const TEMPLATES = ["empty", "minimal", "blog"];
const BASES = ["/", "/docs/"];

// Outside the repo, so create-flux doesn't find Flux's workspace.
const work = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), "flux-packaged-")));

try {
  console.log(`Node ${process.version}`);
  const flux = await pack("packages/flux", ["src/index.mjs", "src/index.d.ts", "README.md"]);
  const createFlux = await pack("packages/create-flux", [
    "bin/create-flux.mjs",
    "templates/blog/index.md",
    "README.md",
  ]);
  for (const template of TEMPLATES) {
    console.log(`\n${template} starter`);
    const site = await create(template, createFlux, flux);
    for (const base of BASES) {
      await buildAndCheck(site, base);
      await serveAndCheck(site, base);
    }
  }
  console.log("\nAll packaged checks passed.");
} finally {
  if (process.env.KEEP) console.log(`Kept ${work}`);
  else await fs.rm(work, { recursive: true, force: true });
}

function npm([command, ...args], cwd) {
  const quiet = ["--no-audit", "--no-fund", "--loglevel=error"];
  return run("npm", [command, ...quiet, ...args], { cwd, maxBuffer: 64 * 1024 * 1024 });
}

// Packs a package as npm publishes it, and checks what goes in the tarball.
async function pack(dir, expected) {
  const { stdout } = await npm(
    ["pack", "--json", "--pack-destination", work],
    path.join(repo, dir),
  );
  const [info] = JSON.parse(stdout);
  const files = info.files.map((file) => file.path);
  for (const file of [...expected, "LICENSE", "package.json"]) {
    assert.ok(files.includes(file), `${info.name} tarball has ${file}`);
  }
  const stray = files.filter((file) => /^(test|node_modules)\//.test(file));
  assert.deepEqual(stray, [], `${info.name} tarball leaves out tests`);
  console.log(`packed ${info.name}@${info.version}: ${files.length} files`);
  return { ...info, tarball: path.join(work, info.filename) };
}

async function create(template, createFlux, flux) {
  const name = `site-${template}`;
  const site = path.join(work, name);
  const args = ["create-flux", name, "--yes", "--template", template];
  await npm(["exec", "--yes", `--package=${createFlux.tarball}`, "--", ...args], work);
  const manifest = await readJson(path.join(site, "package.json"));
  assert.match(manifest.devDependencies.vite, /^\^8\./, "the starter asks for Vite 8");
  // The empty starter has no pages yet: add one, as the quick start does.
  if (template === "empty") await fs.writeFile(path.join(site, "index.md"), "# Hello\n");

  const install = [flux.tarball];
  if (pinned.vite) install.push(`vite@${pinned.vite}`);
  if (pinned.shiki && manifest.devDependencies.shiki) install.push(`shiki@${pinned.shiki}`);
  await npm(["install", "--save-dev", ...install], site);

  const version = async (pkg) =>
    (await readJson(path.join(site, "node_modules", pkg, "package.json"))).version;
  const installed = {
    "@zetafield/flux": await version("@zetafield/flux"),
    vite: await version("vite"),
  };
  if (manifest.devDependencies.shiki) installed.shiki = await version("shiki");
  assert.equal(installed["@zetafield/flux"], flux.version, "the packed Flux is installed");
  if (pinned.vite) assert.equal(installed.vite, pinned.vite);
  if (pinned.shiki && installed.shiki) assert.equal(installed.shiki, pinned.shiki);
  const list = Object.entries(installed).map(([pkg, v]) => `${pkg} ${v}`);
  console.log(`  created with ${list.join(", ")}`);
  return site;
}

// Builds the site and checks that every local link and asset in its pages
// is under the base and is a file in the build.
async function buildAndCheck(site, base) {
  await vite(site, ["build", "--base", base]);
  const dist = path.join(site, "dist");
  const pages = await htmlFiles(dist);
  assert.ok(pages.includes("index.html"), "the build has index.html");

  let links = 0;
  for (const page of pages) {
    const html = await fs.readFile(path.join(dist, page), "utf8");
    for (const [, url] of html.matchAll(/\s(?:href|src)="([^"]+)"/g)) {
      if (!url.startsWith("/") || url.startsWith("//")) continue;
      assert.ok(url.startsWith(base), `${page}: ${url} is under ${base}`);
      const file = decodeURI(url.slice(base.length).split(/[?#]/)[0]);
      const candidates = [file, `${file}.html`, path.join(file, "index.html")];
      assert.ok(
        candidates.some((candidate) => isFile(path.join(dist, candidate))),
        `${page}: ${url} is in the build`,
      );
      links++;
    }
  }
  console.log(`  build at ${base}: ${pages.length} pages, ${links} local links, all found`);
}

// Starts the dev server and loads the URL of each page in the build.
async function serveAndCheck(site, base) {
  const port = await freePort();
  const server = spawn(
    process.execPath,
    [viteBin(site), "--host", "127.0.0.1", "--port", String(port), "--strictPort", "--base", base],
    { cwd: site, stdio: ["ignore", "pipe", "pipe"] },
  );
  let output = "";
  server.stdout.on("data", (chunk) => (output += chunk));
  server.stderr.on("data", (chunk) => (output += chunk));
  const origin = `http://127.0.0.1:${port}`;
  try {
    await waitFor(origin + base, server, () => output);
    const urls = (await htmlFiles(path.join(site, "dist"))).map((page) => base + pageUrl(page));
    for (const url of urls) {
      const res = await fetch(origin + url);
      const body = await res.text();
      assert.equal(res.status, 200, `dev ${url}: ${res.status}\n${output}`);
      assert.ok(body.includes(`${base}@vite/client`), `dev ${url} has Vite's client`);
    }
    console.log(`  dev at ${base}: ${urls.length} pages served`);
  } finally {
    server.kill();
  }
}

async function vite(site, args) {
  try {
    await run(process.execPath, [viteBin(site), ...args], { cwd: site });
  } catch (error) {
    throw new Error(`vite ${args.join(" ")} failed:\n${error.stdout}\n${error.stderr}`);
  }
}

function viteBin(site) {
  return path.join(site, "node_modules", "vite", "bin", "vite.js");
}

async function waitFor(url, server, output) {
  for (let i = 0; i < 100; i++) {
    if (server.exitCode !== null) throw new Error(`The dev server stopped:\n${output()}`);
    try {
      await fetch(url);
      return;
    } catch {
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
  }
  throw new Error(`The dev server didn't start:\n${output()}`);
}

function freePort() {
  return new Promise((resolve, reject) => {
    const probe = net.createServer().listen(0, "127.0.0.1", () => {
      const { port } = probe.address();
      probe.close(() => resolve(port));
    });
    probe.on("error", reject);
  });
}

async function htmlFiles(dir) {
  const entries = await fs.readdir(dir, { recursive: true });
  return entries
    .map((entry) => entry.split(path.sep).join("/"))
    .filter((entry) => entry.endsWith(".html"))
    .sort();
}

// about.html is served at about, blog/index.html at blog/.
function pageUrl(page) {
  if (page === "index.html") return "";
  if (page.endsWith("/index.html")) return page.slice(0, -"index.html".length);
  return page.slice(0, -".html".length);
}

function isFile(file) {
  return statSync(file, { throwIfNoEntry: false })?.isFile() ?? false;
}

async function readJson(file) {
  return JSON.parse(await fs.readFile(file, "utf8"));
}

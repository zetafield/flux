// Building a site and checking what's in the build.

import assert from "node:assert/strict";
import { statSync } from "node:fs";
import fs from "node:fs/promises";
import path from "node:path";
import { run } from "./package.mjs";

export function viteBin(site) {
  return path.join(site, "node_modules", "vite", "bin", "vite.js");
}

export async function vite(site, args) {
  try {
    return await run(process.execPath, [viteBin(site), ...args], { cwd: site });
  } catch (error) {
    throw new Error(`vite ${args.join(" ")} failed:\n${error.stdout}\n${error.stderr}`);
  }
}

// Builds the site with a base, and returns the build folder.
export async function build(site, base) {
  await vite(site, ["build", "--base", base]);
  return path.join(site, "dist");
}

// The HTML files in a folder, as sorted paths with forward slashes.
export async function htmlFiles(dir) {
  const entries = await fs.readdir(dir, { recursive: true });
  return entries
    .map((entry) => entry.split(path.sep).join("/"))
    .filter((entry) => entry.endsWith(".html"))
    .sort();
}

// about.html is served at about, blog/index.html at blog/.
export function pageUrl(page) {
  if (page === "index.html") return "";
  if (page.endsWith("/index.html")) return page.slice(0, -"index.html".length);
  return page.slice(0, -".html".length);
}

export function isFile(file) {
  return statSync(file, { throwIfNoEntry: false })?.isFile() ?? false;
}

// Values of an attribute in HTML, quoted either way or unquoted, outside code
// samples, which show HTML as text.
export function attributes(html, names = ["href", "src"]) {
  const markup = html.replace(/<(pre|code)\b[\s\S]*?<\/\1>/g, "");
  const pattern = new RegExp(
    `\\s(?:${names.join("|")})\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s"'>]+))`,
    "gi",
  );
  return [...markup.matchAll(pattern)].map((match) =>
    (match[1] ?? match[2] ?? match[3]).replaceAll("&amp;", "&").trim(),
  );
}

// Checks every href and src in the pages: a local URL, relative or not, must
// be under the base and be a file in the build, and none of Vite's %NAME%
// placeholders may be left unreplaced. A misspelled one, like %BSAE_URL%,
// fails as a file that isn't in the build. Returns how many local URLs it checked.
export async function checkLinks(dist, pages, base) {
  const origin = "http://site.test";
  let links = 0;
  for (const page of pages) {
    const html = await fs.readFile(path.join(dist, page), "utf8");
    for (const value of attributes(html)) {
      const where = `${page}: ${value}`;
      assert.doesNotMatch(
        value,
        // Only Vite's names: caf%C3%A9.pdf is a file name, not %C3%.
        /%(?:BASE_URL|MODE|DEV|PROD|SSR|VITE_[A-Z0-9_]+)%/i,
        `${where} has an unreplaced placeholder`,
      );
      // External URLs, mailto: and the like, protocol-relative URLs, fragments.
      if (/^[a-z][a-z0-9+.-]*:/i.test(value) || value.startsWith("//") || value.startsWith("#")) {
        continue;
      }
      const url = new URL(value, origin + base + pageUrl(page));
      assert.equal(url.origin, origin, `${where} stays on the site`);
      assert.ok(url.pathname.startsWith(base), `${where} is under ${base}`);
      const file = decodeURIComponent(url.pathname.slice(base.length));
      const candidates = [file, `${file}.html`, path.join(file, "index.html")];
      assert.ok(
        candidates.some((candidate) => isFile(path.join(dist, candidate))),
        `${where} is in the build`,
      );
      links++;
    }
  }
  return links;
}

// The link check must catch these, or a broken site would pass.
export async function checkTheLinkCheck(work) {
  const dist = path.join(work, "link-check");
  await fs.mkdir(path.join(dist, "blog"), { recursive: true });
  await fs.writeFile(path.join(dist, "index.html"), '<a href="blog/">Blog</a>');
  await fs.writeFile(path.join(dist, "café.pdf"), "");
  const good = [
    '<a href="/docs/">Home</a> <a href="../">Up</a> <a href=\'./\'>Blog</a> <a href="#top">Top</a>',
    '<a href="https://example.com/x">Out</a> <a href="mailto:a@example.com">Mail</a>',
    '<pre><code>&lt;a href="/elsewhere"&gt;</code></pre><img src=../index.html>',
    '<a href="/docs/caf%C3%A9.pdf">Menu</a>',
  ];
  await fs.writeFile(path.join(dist, "blog/index.html"), good.join("\n"));
  await checkLinks(dist, ["blog/index.html", "index.html"], "/docs/");

  const broken = [
    '<a href="missing-page">Broken</a>',
    '<a href="%BASE_URl%other">Unresolved placeholder</a>',
    '<a href="%BASE_URL%">Unreplaced</a>',
    '<a href="%BSAE_URL%about">Misspelled placeholder</a>',
    "<a href='/outside/'>Outside the base</a>",
    "<a href=/docs/missing>Unquoted</a>",
  ];
  for (const link of broken) {
    await fs.writeFile(path.join(dist, "blog/index.html"), link);
    await assert.rejects(checkLinks(dist, ["blog/index.html"], "/docs/"), `catches ${link}`);
  }
  await fs.rm(dist, { recursive: true });
  console.log(`the link check catches ${broken.length} kinds of broken links`);
}

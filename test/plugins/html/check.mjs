// A plugin's transformIndexHtml hooks see each Flux page once, at the same
// path and file in the build and in dev, as for a hand-written HTML file, and
// the scripts and styles they inject are processed by Vite.

import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";

export async function build({ site, pages, html, linked, read }) {
  const calls = JSON.parse(await fs.readFile(path.join(site, "probe.json"), "utf8"));
  const expected = pages.flatMap((page) => [`pre /${page} ${page}`, `post /${page} ${page}`]);
  assert.deepEqual([...calls].sort(), expected.sort(), "each hook sees each page once");

  for (const page of pages) {
    const markup = await html(page);
    checkMeta(markup, page);
    const css = (await Promise.all(linked(markup, ".css").map((file) => read(file)))).join("");
    assert.ok(css.includes(".probe-injected"), `${page}: the injected stylesheet is bundled`);
    assert.ok(css.includes("font-family"), `${page}: with the page's own styles`);
    const js = (await Promise.all(linked(markup, ".js").map((file) => read(file)))).join("");
    // Vite bundles a page's module scripts together, and its styles.
    assert.match(js, /probe\s*=\s*["'`]injected["'`]/, `${page}: the injected script is bundled`);
    assert.match(js, /ready\s*=\s*["'`]yes["'`]/, `${page}: with the page's own script`);
  }
  return `pre and post hooks saw ${pages.length} pages once; injected tags bundled`;
}

export async function dev({ server, base, pages, pageUrl }) {
  for (const page of pages) {
    const { text } = await server.get(base + pageUrl(page));
    checkMeta(text, page);
    for (const file of ["injected.css", "injected.js"]) {
      const url = `${base}assets/probe/${file}`;
      assert.ok(text.includes(`"${url}"`), `${page}: links ${url}`);
      assert.equal((await server.get(url)).status, 200, `${url} is served`);
    }
  }
  return `hooks see the same paths and files as in the build`;
}

// Each hook ran once on the page, saw its output path and file, and in order.
function checkMeta(markup, page) {
  const pre = [...markup.matchAll(/<meta name="probe-pre" content="([^"]*)"/g)].map((m) => m[1]);
  const post = [...markup.matchAll(/<meta name="probe-post" content="([^"]*)"/g)].map((m) => m[1]);
  assert.deepEqual(pre, [`/${page} ${page}`], `${page}: the pre hook ran once`);
  assert.deepEqual(
    post,
    [`/${page} ${page} saw-pre`],
    `${page}: the post hook ran once, after pre`,
  );
}

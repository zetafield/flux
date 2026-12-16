// vite-plugin-pwa adds its manifest and service worker to every page, and
// precaches every page, under the base.

import assert from "node:assert/strict";

export async function build({ base, pages, html, read, exists }) {
  for (const file of ["manifest.webmanifest", "sw.js", "registerSW.js"]) {
    assert.ok(exists(file), `the build has ${file}`);
  }
  for (const page of pages) {
    const markup = await html(page);
    assert.ok(
      markup.includes(`<link rel="manifest" href="${base}manifest.webmanifest">`),
      `${page}: manifest`,
    );
    assert.ok(
      markup.includes(`src="${base}registerSW.js"`),
      `${page}: registers the service worker`,
    );
  }
  const manifest = JSON.parse(await read("manifest.webmanifest"));
  assert.equal(manifest.scope, base, "the manifest's scope is the base");
  assert.equal(manifest.start_url, base, "the manifest's start_url is the base");
  const register = await read("registerSW.js");
  assert.ok(register.includes(`register('${base}sw.js', { scope: '${base}' })`), register);
  const worker = await read("sw.js");
  for (const page of pages) assert.ok(worker.includes(`url:"${page}"`), `sw.js precaches ${page}`);
  return `manifest, registration and precache of all ${pages.length} pages under the base`;
}

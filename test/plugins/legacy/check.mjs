// @vitejs/plugin-legacy adds legacy bundles to every page, though Flux's
// pages are HTML entries that exist only in memory.

import assert from "node:assert/strict";
import { attributes } from "../../../scripts/helpers/site.mjs";

export async function build({ base, pages, html, files, exists, read }) {
  const all = await files();
  assert.ok(
    all.some((file) => /^assets\/polyfills-legacy-.*\.js$/.test(file)),
    "legacy polyfills",
  );
  assert.ok(
    all.some((file) => /^assets\/main-legacy-.*\.js$/.test(file)),
    "a legacy main bundle",
  );

  for (const page of pages) {
    const markup = await html(page);
    assert.match(
      markup,
      /<script type="module" crossorigin src="[^"]+\.js"/,
      `${page}: modern bundle`,
    );
    assert.match(markup, /<script nomodule>/, `${page}: Safari 10.1 nomodule fix`);
    assert.match(
      markup,
      /<script nomodule crossorigin id="vite-legacy-polyfill" src="/,
      `${page}: polyfills`,
    );
    const entry = attributes(
      markup.match(/<script nomodule[^>]*id="vite-legacy-entry"[^>]*>/)?.[0] ?? "",
      ["data-src"],
    );
    assert.equal(entry.length, 1, `${page}: legacy entry`);
    assert.ok(entry[0].startsWith(`${base}assets/`), `${page}: ${entry[0]} is under the base`);
    const file = entry[0].slice(base.length);
    assert.ok(exists(file), `${page}: ${entry[0]} is in the build`);
    // A legacy chunk, in SystemJS format, not the modern bundle.
    assert.match(file, /-legacy-[\w-]+\.js$/, `${page}: ${entry[0]} is a legacy chunk`);
    assert.match(await read(file), /System\.register\(/, `${page}: ${entry[0]} is SystemJS`);
  }
  return `modern and legacy bundles on all ${pages.length} pages`;
}

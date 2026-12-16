// Tailwind CSS finds classes in every kind of source Flux builds from, with
// no Flux-specific configuration, and picks up template changes in dev.

import assert from "node:assert/strict";

// One class from each kind of source in the test site.
const CLASSES = {
  "text-red-500": "index.md",
  "font-bold": "about.html",
  "mt-11": "_layouts/base.liquid",
  "p-9": "_components/header.liquid",
  "mb-12": "blog/post.md",
};

export async function build({ pages, html, linked, read }) {
  const sheets = new Set();
  for (const page of pages) {
    const css = linked(await html(page), ".css");
    assert.equal(css.length, 1, `${page} links one stylesheet`);
    sheets.add(css[0]);
  }
  assert.equal(sheets.size, 1, "every page links the same stylesheet");
  const css = await read([...sheets][0]);
  for (const [name, source] of Object.entries(CLASSES)) {
    assert.ok(
      css.includes(`.${name}{`) || css.includes(`.${name} {`),
      `CSS has .${name}, from ${source}`,
    );
  }
  return `${Object.keys(CLASSES).length} classes from Markdown, HTML and Liquid`;
}

export async function dev({ server, base, write }) {
  const sheet = `${base}assets/main.css?direct`;
  const css = (await server.get(sheet)).text;
  for (const name of Object.keys(CLASSES))
    assert.ok(css.includes(`.${name}`), `dev CSS has .${name}`);

  // A class added to an include reaches the page and the CSS.
  await write(
    "_components/header.liquid",
    '<header class="p-9 pt-13"><a href="%BASE_URL%">Home</a></header>\n',
  );
  await server.until(async () => {
    assert.match((await server.get(base)).text, /class="p-9 pt-13"/, "the page has the new class");
    assert.ok((await server.get(sheet)).text.includes(".pt-13"), "the CSS has the new class");
  });
  return "a class added to an include reaches the page and the CSS";
}

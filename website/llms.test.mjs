import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { build, createServer } from "vite";

test("the docs serve the same site guide and Markdown in dev and production", async (t) => {
  const guide = await readFile("../packages/create-flux/skills/flux/references/site.md", "utf8");
  const nav = JSON.parse(await readFile("_data/nav.json", "utf8"));
  const { url } = JSON.parse(await readFile("_data/site.json", "utf8"));
  const { output } = await build({ logLevel: "silent", build: { write: false } });
  const server = await createServer({ logLevel: "silent", server: { host: "127.0.0.1", port: 0 } });
  t.after(() => server.close());
  await server.listen();

  for (const name of ["llms.txt", "llms-full.txt"]) {
    const response = await fetch(new URL(name, server.resolvedUrls.local[0]));
    assert.equal(response.status, 200);
    assert.match(response.headers.get("content-type"), /^text\/plain/);
    const text = await response.text();
    assert.equal(text, output.find((asset) => asset.fileName === name).source);
    assert.ok(text.startsWith(guide));
    for (const item of nav.flatMap((group) => group.items)) {
      assert.ok(text.includes(new URL(item.url, url).href), item.url);
    }
    const concepts = await readFile("concepts.md", "utf8");
    const body = concepts.slice(concepts.indexOf("\n---\n") + 5).trim();
    assert.equal(text.includes(body), name === "llms-full.txt");
  }
});

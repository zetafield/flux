// vite-imagetools transforms an image imported from a page's inline module,
// relative to the page's folder, in the build and in dev.

import assert from "node:assert/strict";
import { attributes } from "../../../scripts/helpers/site.mjs";

export const pages = ["blog/photos/gallery.html"];

export async function build({ base, html, linked, read, files }) {
  const images = (await files()).filter((file) => file.endsWith(".webp"));
  assert.equal(images.length, 1, "the build has one WebP image");
  checkWebp(await read(images[0], null), "the built image");

  // The page's script, or a chunk it loads, has the image's URL, whole and
  // quoted: under the base, once.
  const scripts = linked(await html("blog/photos/gallery.html"), ".js");
  const code = (await Promise.all(scripts.map((file) => read(file)))).join("\n");
  const url = `${base}${images[0]}`;
  const quoted = new RegExp(`(["'\`])${url.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\1`);
  assert.match(code, quoted, `the page's script has the URL ${url}`);
  return "a 32px WebP from ./cover.png, linked under the base";
}

export async function dev({ server, base }) {
  const page = (await server.get(`${base}blog/photos/gallery`)).text;
  // The attribute is HTML: &amp; is &, as a browser reads it.
  const proxy = attributes(page, ["src"]).find((src) => src.includes("html-proxy"));
  assert.ok(proxy, "the inline module is served as a module");
  const module = (await server.get(proxy)).text;
  const imported = module.match(/from\s+"([^"]*cover\.png[^"]*)"/)?.[1];
  assert.ok(
    imported?.startsWith(`${base}blog/photos/cover.png`),
    `imports ${imported}:\n${module}`,
  );
  const url = (await server.get(imported)).text.match(/export default\s+"([^"]+)"/)?.[1];
  assert.ok(url, "the image import gives a URL");
  const image = await server.get(url);
  assert.equal(image.status, 200, `${url} is served`);
  checkWebp(image.body, "the dev image");
  return "the inline module's ./cover.png import is a 32px WebP";
}

// A WebP image 32 pixels wide.
function checkWebp(bytes, what) {
  assert.equal(bytes.toString("latin1", 0, 4), "RIFF", `${what} is RIFF`);
  assert.equal(bytes.toString("latin1", 8, 12), "WEBP", `${what} is WebP`);
  const chunk = bytes.toString("latin1", 12, 16);
  const width =
    chunk === "VP8 "
      ? bytes.readUInt16LE(26) & 0x3fff
      : chunk === "VP8L"
        ? (bytes.readUInt32LE(21) & 0x3fff) + 1
        : bytes.readUIntLE(24, 3) + 1;
  assert.equal(width, 32, `${what} is 32 pixels wide`);
}

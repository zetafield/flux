import fs from "node:fs";
import path from "node:path";
import { flux } from "@terriblywise/flux";
import { defineConfig } from "vite";

// Records what Vite's transformIndexHtml hooks see, and injects tags that
// Vite must then process like any other.
function htmlProbe() {
  const calls = [];
  let root;
  const where = (ctx) => `${ctx.path} ${path.relative(root, ctx.filename).split(path.sep).join("/")}`;
  return [
    {
      name: "html-probe-pre",
      configResolved(config) {
        root = config.root;
      },
      transformIndexHtml: {
        order: "pre",
        handler(html, ctx) {
          calls.push(`pre ${where(ctx)}`);
          return [
            { tag: "meta", attrs: { name: "probe-pre", content: where(ctx) }, injectTo: "head" },
            { tag: "link", attrs: { rel: "stylesheet", href: "/assets/probe/injected.css" }, injectTo: "head" },
            { tag: "script", attrs: { type: "module", src: "/assets/probe/injected.js" }, injectTo: "body" },
          ];
        },
      },
      closeBundle() {
        fs.writeFileSync(path.join(root, "probe.json"), JSON.stringify(calls));
      },
    },
    {
      name: "html-probe-post",
      transformIndexHtml: {
        order: "post",
        handler(html, ctx) {
          calls.push(`post ${where(ctx)}`);
          const saw = html.includes('name="probe-pre"') ? "saw-pre" : "no-pre";
          return [{ tag: "meta", attrs: { name: "probe-post", content: `${where(ctx)} ${saw}` }, injectTo: "head" }];
        },
      },
    },
  ];
}

export default defineConfig({
  plugins: [flux(), htmlProbe()],
});

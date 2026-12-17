// Benchmarks Flux on generated sites: a production build, the dev server's
// start and first pages, and how long an edit takes to show. Each size and
// mode gets a freshly generated site and its own process, so its timings and
// memory are its own.
//
// Usage: node scripts/bench.mjs [pages...] [--highlight] [--only flux|scan|build|dev]
//   node scripts/bench.mjs                  1,000 and 5,000 pages
//   node scripts/bench.mjs 500 2000 10000 --highlight
// Sites have at least 6 pages: home, archive, about and three posts.
//
// flux:  Flux's own work, without Vite: scan the site and render every page.
// scan:  the dev server's incremental scanner, without Vite: the first scan,
//        then a scan after an edit, an addition, a deletion and a rename
//        (the median of five each).
// build: vite build, from start to the files written.
// dev:   vite dev. start is createServer and listen. first page includes
//        the scan; edit is from saving a post to the page showing it.
//
// The pages are blog posts of about 600 words, with headings, a list, a
// table and a code block, in a layout that lists recent posts. The archive
// page lists every post.
//
// Known limits:
// - Vite 8.4: build time per page grows with the page count. For each page,
//   Vite's HTML plugin searches the whole bundle for the page's entry chunk
//   (`Object.values(bundle).find(...)` in generateBundle). With that search
//   made once, 10,000 pages build in about 56s instead of 283s. Reported in
//   https://github.com/vitejs/vite/issues/24476
// - In dev on Linux, after a change, Vite's file watcher lists the changed
//   file's folder and checks every file in it: about 1s for the 10,000 posts
//   in posts/ here. Edits are much faster with smaller folders. macOS
//   (FSEvents) doesn't do this.

import { execFile } from "node:child_process";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { setTimeout } from "node:timers/promises";
import { promisify } from "node:util";

const MODES = ["flux", "scan", "build", "dev"];
const MIN_PAGES = 6;
const USAGE = `Usage: node scripts/bench.mjs [pages...] [--highlight] [--only ${MODES.join("|")}]`;

function report({ pages, flux, scan, build, dev }) {
  const ms = (value) => `${Math.round(value).toLocaleString("en")} ms`;
  const perPage = (value) => `${(value / pages).toFixed(2)} ms/page`;
  const mb = (bytes) => `${Math.round(bytes / 2 ** 20)} MB`;

  console.log(`\n${pages.toLocaleString("en")} pages`);
  if (flux) {
    console.log(
      `  flux   scan ${ms(flux.scan)}, render ${ms(flux.render)} (${perPage(flux.render)}), ${mb(flux.rss)}`,
    );
  }
  if (scan) {
    console.log(
      `  scan   first ${ms(scan.first)}, after an edit ${ms(scan.edit)}, addition ${ms(scan.added)}, ` +
        `deletion ${ms(scan.removed)}, rename ${ms(scan.renamed)}, ${mb(scan.rss)}`,
    );
  }
  if (build) {
    console.log(`  build  ${ms(build.total)} (${perPage(build.total)}), ${mb(build.rss)}`);
  }
  if (dev) {
    console.log(
      `  dev    start ${ms(dev.start)}, first page ${ms(dev.first)}, next page ${ms(dev.next)}, ` +
        `archive ${ms(dev.archive)}, edit ${ms(dev.edit)}, new page ${ms(dev.added)}, ${mb(dev.rss)}`,
    );
  }
}

/** Generate the site here, then measure it in a child process. */
async function run(mode, pages, highlight) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "flux-bench-"));
  try {
    await generate(root, pages);
    // File system events from writing the site can arrive late (FSEvents on
    // macOS). In the dev server, they would make Flux scan the site again.
    await setTimeout(2000);
    const { stdout } = await promisify(execFile)(
      process.execPath,
      [fileURLToPath(import.meta.url), "--child", mode, root, highlight],
      { maxBuffer: 1 << 24 },
    );
    return JSON.parse(stdout.trim().split("\n").at(-1));
  } finally {
    await fs.rm(root, { recursive: true, force: true, maxRetries: 5 });
  }
}

async function measure(mode, root, highlight) {
  const options = { markdown: { highlight } };
  if (mode === "flux") return await measureFlux(root, options);
  if (mode === "scan") return await measureScan(root);
  if (mode === "build") return await measureBuild(root, options);
  return await measureDev(root, options);
}

async function measureFlux(root, options) {
  const { scanSite } = await import("../src/site.mjs");
  const { createRenderer } = await import("../src/render.mjs");
  let start = performance.now();
  const site = await scanSite({ root, outDir: path.join(root, "dist") });
  const scan = performance.now() - start;
  start = performance.now();
  const { render } = await createRenderer(site, options);
  await Promise.all(site.pages.map((page) => render(page)));
  return { scan, render: performance.now() - start };
}

async function measureScan(root) {
  const { createScanner } = await import("../src/site.mjs");
  const scanner = createScanner({ root, outDir: path.join(root, "dist") });
  const posts = path.join(root, "posts");
  /** Make a change, report its files, and time the scan. Then check it took effect. */
  const time = async (name, change) => {
    const { files, shows } = await change();
    for (const file of files) scanner.change(path.join(posts, file));
    const start = performance.now();
    const site = await scanner.scan();
    const ms = performance.now() - start;
    if (!shows(site)) throw new Error(`The scan after the ${name} doesn't show it.`);
    return ms;
  };
  const median = async (name, change) => {
    const times = [];
    for (let i = 0; i < 5; i++) times.push(await time(name, () => change(i)));
    return times.sort((a, b) => a - b)[2];
  };

  const start = performance.now();
  await scanner.scan();
  const first = performance.now() - start;

  const edited = postFile(3);
  const source = await fs.readFile(path.join(posts, edited), "utf8");
  const added = (i) => `2030-01-01-added-${i}.md`;
  const renamed = postFile(2);
  return {
    first,
    edit: await median("edit", async (i) => {
      await fs.writeFile(path.join(posts, edited), `${source}\nEdit ${i}\n`);
      return {
        files: [edited],
        shows: (site) => site.byUrl.get("/posts/post-3").body.includes(`Edit ${i}`),
      };
    }),
    added: await median("addition", async (i) => {
      await fs.writeFile(path.join(posts, added(i)), "---\ntitle: Added\n---\n");
      return { files: [added(i)], shows: (site) => site.byUrl.has(`/posts/added-${i}`) };
    }),
    removed: await median("deletion", async (i) => {
      await fs.rm(path.join(posts, added(i)));
      return { files: [added(i)], shows: (site) => !site.byUrl.has(`/posts/added-${i}`) };
    }),
    renamed: await median("rename", async (i) => {
      const [from, to] = i % 2 ? ["renamed.md", renamed] : [renamed, "renamed.md"];
      await fs.rename(path.join(posts, from), path.join(posts, to));
      const [gone, there] =
        i % 2 ? ["/posts/renamed", "/posts/post-2"] : ["/posts/post-2", "/posts/renamed"];
      return { files: [from, to], shows: (site) => site.byUrl.has(there) && !site.byUrl.has(gone) };
    }),
  };
}

async function measureBuild(root, options) {
  const { build } = await import("vite");
  const { flux } = await import("../src/index.mjs");
  const start = performance.now();
  await build({ root, configFile: false, logLevel: "silent", plugins: [flux(options)] });
  return { total: performance.now() - start };
}

async function measureDev(root, options) {
  const { createServer } = await import("vite");
  const { flux } = await import("../src/index.mjs");

  const start = performance.now();
  const server = await createServer({
    root,
    configFile: false,
    logLevel: "silent",
    plugins: [flux(options)],
    server: { host: "127.0.0.1", port: 0 },
  });
  await server.listen();
  const result = { start: performance.now() - start };
  const origin = new URL(server.resolvedUrls.local[0]).origin;

  const time = async (work) => {
    const start = performance.now();
    await work();
    return performance.now() - start;
  };
  /** Until the page shows the text, asking every 5 ms. */
  const until = async (url, text) => {
    for (let tries = 0; tries < 6000; tries++) {
      const response = await fetch(origin + url);
      const body = await response.text();
      if (response.status === 200 && body.includes(text)) return;
      await setTimeout(5);
    }
    throw new Error(`${url} never showed ${text}`);
  };

  try {
    result.first = await time(() => until("/posts/post-1", "</html>"));
    result.next = await time(() => until("/posts/post-2", "</html>"));
    result.archive = await time(() => until("/posts/", "</html>"));

    // An edit to a post: the median of three, after one to warm up.
    const file = path.join(root, "posts", postFile(3));
    const source = await fs.readFile(file, "utf8");
    const edits = [];
    for (let i = 0; i < 4; i++) {
      const marker = `edited-${i}`;
      edits.push(
        await time(async () => {
          await fs.writeFile(file, source.replace("## Notes", `## Notes\n\n${marker}`));
          await until("/posts/post-3", marker);
        }),
      );
    }
    result.edit = edits.slice(1).sort((a, b) => a - b)[1];

    result.added = await time(async () => {
      await fs.writeFile(
        path.join(root, "posts", "2030-01-01-added.md"),
        "---\ntitle: Added\n---\n\nA new post.\n",
      );
      await until("/posts/added", "A new post.");
    });
  } finally {
    await server.close();
  }
  return result;
}

// The site ----------------------------------------------------------------

const WORDS = (
  "the of content layer page site build vite markdown html template data " +
  "post blog writing native web fast small plain file folder link image " +
  "style script module theme draft date author reader browser server"
).split(" ");

/** The same words for the same seed, so every run builds the same site. */
function words(seed, count) {
  const text = [];
  let state = seed;
  for (let i = 0; i < count; i++) {
    state = (Math.imul(state, 1103515245) + 12345) >>> 0;
    text.push(WORDS[(state >>> 8) % WORDS.length]);
  }
  return text.join(" ");
}

function postFile(n) {
  const year = 2015 + (n % 10);
  const month = String((n % 12) + 1).padStart(2, "0");
  const day = String((n % 28) + 1).padStart(2, "0");
  return `${year}-${month}-${day}-post-${n}.md`;
}

function post(n) {
  const paragraph = (i) => `${words(n * 10 + i, 70)}.`;
  return `---
title: Post ${n}, ${words(n, 4)}
author: ${n % 3 === 0 ? "ada" : "grace"}
tags: [${words(n, 3).split(" ").join(", ")}]
layout: post
---

${paragraph(1)} See the [archive](/posts/) or [post ${n + 1}](/posts/post-${n + 1}).

## Background

${paragraph(2)}

${paragraph(3)} Written by {{ data.authors[page.author].name }}.

- ${words(n + 1, 8)}
- ${words(n + 2, 8)}, with \`inline code\`
- ${words(n + 3, 8)}

## Example

\`\`\`js
import { flux } from "@terriblywise/flux";

export default {
  plugins: [flux({ markdown: { highlight: true } })],
  build: { outDir: "dist-${n}" },
};
\`\`\`

${paragraph(4)}

| Option | Default |
| --- | --- |
| drafts | false |
| highlight | false |

> ${paragraph(5)}

## Notes

${paragraph(6)}

${paragraph(7)}
`;
}

async function generate(root, pages) {
  const files = {
    "_data/site.json": JSON.stringify({ name: "Bench", nav: ["/", "/posts/", "/about"] }),
    "_data/authors.json": JSON.stringify({ ada: { name: "Ada" }, grace: { name: "Grace" } }),
    "assets/main.css": "body { font-family: system-ui; max-width: 40rem; margin: auto; }",
    "assets/main.js": "document.documentElement.dataset.js = '';",
    "_includes/head.liquid": `<meta charset="utf-8">
<title>{{ page.title }} - {{ data.site.name }}</title>
<link rel="stylesheet" href="/assets/main.css">
<script type="module" src="/assets/main.js"></script>`,
    "_includes/nav.liquid": `<nav>{% for url in data.site.nav %}<a href="{{ url }}">{{ url }}</a> {% endfor %}</nav>`,
    "_layouts/base.liquid": `<!doctype html>
<html lang="en"><head>{% include 'head' %}</head>
<body>{% include 'nav' %}<main>{{ content }}</main></body></html>`,
    "_layouts/post.liquid": `<!doctype html>
<html lang="en"><head>{% include 'head' %}</head>
<body>{% include 'nav' %}
<article><h1>{{ page.title }}</h1>
<p>{{ page.date | date: "%B %-d, %Y" }} by {{ data.authors[page.author].name }}
{% for tag in page.tags %}<a href="/posts/#{{ tag }}">#{{ tag }}</a> {% endfor %}</p>
{{ content }}</article>
<aside><h2>Recent</h2><ul>{% for post in collections.posts limit: 5 %}
<li><a href="{{ post.url }}">{{ post.title }}</a></li>{% endfor %}</ul></aside>
</body></html>`,
    "index.md": `---
title: Home
---

# {{ data.site.name }}

{% for post in collections.posts limit: 20 %}
- [{{ post.title }}]({{ post.url }}), {{ post.date | date: "%Y-%m-%d" }}
{%- endfor %}
`,
    "posts/index.md": `---
title: Archive
---

# Every post

{% for post in collections.posts %}
- [{{ post.title }}]({{ post.url }}), {{ post.date | date: "%Y-%m-%d" }}
{%- endfor %}
`,
    "about.html": `---
title: About
---
<h1>About</h1><p>${words(0, 50)}</p>`,
  };
  // The home page, the archive and about, then the posts.
  for (let n = 1; n <= pages - 3; n++) files[`posts/${postFile(n)}`] = post(n);

  for (const dir of ["_data", "_includes", "_layouts", "assets", "posts"]) {
    await fs.mkdir(path.join(root, dir), { recursive: true });
  }
  // In batches, to stay under the limit of open files.
  const entries = Object.entries(files);
  for (let i = 0; i < entries.length; i += 64) {
    await Promise.all(
      entries
        .slice(i, i + 64)
        .map(([file, content]) => fs.writeFile(path.join(root, file), content)),
    );
  }
}

// After everything above is defined.
await main(process.argv.slice(2));

async function main(args) {
  if (args[0] === "--child") {
    const [, mode, root, highlight] = args;
    const result = await measure(mode, root, highlight === "true");
    result.rss = process.resourceUsage().maxRSS * 1024;
    console.log(JSON.stringify(result));
    process.exit(0); // The dev server keeps the process alive after close()
  }

  let highlight = false;
  let modes = MODES;
  const sizes = [];
  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg === "--highlight") highlight = true;
    else if (arg === "--only" && MODES.includes(args[i + 1])) modes = [args[++i]];
    else if (/^\d+$/.test(arg) && Number(arg) >= MIN_PAGES) sizes.push(Number(arg));
    else {
      const problem =
        arg === "--only"
          ? `--only takes one of: ${MODES.join(", ")}`
          : /^\d+$/.test(arg)
            ? `${arg} pages is too few: the site has at least ${MIN_PAGES}.`
            : `Unknown argument: ${arg}`;
      console.error(problem);
      console.error(USAGE);
      process.exit(1);
    }
  }
  if (sizes.length === 0) sizes.push(1000, 5000);

  const { version } = await import("vite");
  console.log(
    `Node ${process.version}, Vite ${version}, ${os.cpus().length} CPUs` +
      (highlight ? ", Shiki highlighting" : ""),
  );

  for (const pages of sizes) {
    const row = { pages };
    for (const mode of modes) row[mode] = await run(mode, pages, highlight);
    report(row);
  }
}

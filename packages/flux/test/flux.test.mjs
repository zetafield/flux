import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { after, before, describe, test } from "node:test";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { Feed } from "feed";
import markedFootnote from "marked-footnote";
import { build, createServer } from "vite";
import { flux } from "../src/index.mjs";

const fixture = fileURLToPath(new URL("./fixtures/site", import.meta.url));
const tempDirs = [];

after(() => Promise.all(tempDirs.map((dir) => fs.rm(dir, { recursive: true, force: true }))));

/** Copy the fixture to a temp folder, plus a fake package in node_modules. */
async function copyFixture() {
  const root = await tempDir();
  await fs.cp(fixture, root, { recursive: true });
  await writeFiles(root, {
    "node_modules/fake-normalize/normalize.css": "html { margin: 0; }",
  });
  return root;
}

async function tempDir() {
  // The real path: on macOS the temp folder is a link (/var to /private/var),
  // and Vite resolves files by their real path.
  const dir = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), "flux-test-")));
  tempDirs.push(dir);
  return dir;
}

async function writeFiles(root, files) {
  for (const [file, content] of Object.entries(files)) {
    await fs.mkdir(path.dirname(path.join(root, file)), { recursive: true });
    await fs.writeFile(path.join(root, file), content);
  }
}

async function site(files) {
  const root = await tempDir();
  await writeFiles(root, files);
  return root;
}

function buildSite(root, options, viteConfig = {}) {
  return build({
    root,
    configFile: false,
    logLevel: "silent",
    plugins: [flux(options)],
    ...viteConfig,
  });
}

const read = (root, file) => fs.readFile(path.join(root, "dist", file), "utf8");

describe("build", () => {
  let root;
  before(async () => {
    root = await copyFixture();
    await buildSite(root, { markdown: { highlight: true } });
  });

  test("writes one HTML file per page, and nothing else from content", async () => {
    const files = await fs.readdir(path.join(root, "dist"), { recursive: true });
    const html = files.filter((f) => f.endsWith(".html")).sort();
    assert.deepEqual(html, [
      "about.html",
      "blog/index.html",
      "blog/second.html",
      "blog/welcome.html",
      "code.html",
      "index.html",
      "raw.html", // from public/
    ]);
  });

  test("leaves no temp folder behind", () => {
    assert.equal(existsSync(path.join(root, "_temp")), false);
    assert.equal(existsSync(path.join(root, ".flux")), false);
  });

  test("bundles CSS from anywhere in the project, including node_modules", async () => {
    const index = await read(root, "index.html");
    assert.doesNotMatch(index, /node_modules/);
    const css = index.match(/href="\/(assets\/main-[\w-]+\.css)"/);
    assert.ok(css, "main stylesheet is hashed");
    const bundled = await read(root, css[1]);
    assert.match(bundled, /margin:0/, "normalize.css from node_modules");
    assert.match(bundled, /color:#639/, "assets/css/main.css (rebeccapurple, minified)");

    const about = await read(root, "about.html");
    assert.doesNotMatch(about, /\/styles\/extra\.css/, "styles/extra.css outside assets/");
  });

  test("copies public/ as-is, without running Liquid", async () => {
    assert.equal((await read(root, "raw.html")).trim(), "<p>{{ not liquid }}</p>");
    assert.equal((await read(root, "robots.txt")).trim(), "User-agent: *");
  });

  test("renders layouts, includes, nested data and page.url", async () => {
    const welcome = await read(root, "blog/welcome.html");
    assert.match(welcome, /<title>Welcome - Fixture Site<\/title>/);
    assert.match(welcome, /<time datetime="2025-08-15">August 15, 2025<\/time>/);
    assert.match(welcome, /<p class="author">Zhe<\/p>/);
    assert.match(await read(root, "index.html"), /<a href="\/" aria-current="page">/);
  });

  test("strips date prefixes in any folder; frontmatter date wins", async () => {
    const index = await read(root, "index.html");
    const links = [...index.matchAll(/<a href="(\/blog\/[^"]*)">[^<]*<\/a> \(([\d-]+)\)/g)];
    assert.deepEqual(
      links.map((m) => [m[1], m[2]]),
      [
        ["/blog/second", "2025-09-01"],
        ["/blog/welcome", "2025-08-15"],
      ],
    );
  });

  test("a folder's index page is not part of its own collection", async () => {
    assert.match(await read(root, "blog/index.html"), /<p>2 posts<\/p>/);
  });

  test("never runs Liquid inside code", async () => {
    // Without highlighting spans, and with % as written (it is &#37; in code).
    const code = (await read(root, "code.html"))
      .replace(/<\/?span[^>]*>/g, "")
      .replaceAll("&#37;", "%");
    assert.match(code, /Rendered: Code/);
    assert.match(code, /<code>\{\{ page.title \}\}<\/code> and <code>\{% if x %\}<\/code>/);
    assert.match(code, /\{\{ page.title \}\}\n\{% for x in y %\}\{% endfor %\}/, "``` fence");
    assert.match(code, /&#x3C;p>\{\{ page.title \}\}&#x3C;\/p>/, "~~~ fence");
    assert.match(code, /const t = "\{\{ page.title \}\}";/, "code in a list");
    assert.match(code, /\{% raw %\}\{\{ quoted \}\}/, "code in a blockquote");
    assert.match(code, /```\n\{\{ nested \}\}\n```/, "```` fence");
  });

  test("highlights code with Shiki", async () => {
    assert.match(
      await read(root, "code.html"),
      /class="shiki shiki-themes github-light github-dark"/,
    );
  });

  test("Vite's %ENV% replacement leaves code samples alone", async () => {
    const page = [
      '<a href="%BASE_URL%about">About</a>',
      "",
      "Inline `%MODE%` and `%BASE_URL%`.",
      "",
      "```html",
      '<link href="%BASE_URL%feed.xml" />',
      "```",
    ].join("\n");
    for (const highlight of [false, true]) {
      const root = await site({ "index.md": page, "about.md": "# About" });
      await buildSite(root, { markdown: { highlight } }, { base: "/docs/" });
      const html = await read(root, "index.html");
      const text = html
        .replace(/<[^>]+>/g, "")
        .replaceAll("&#37;", "%")
        .replaceAll("&quot;", '"');
      assert.match(html, /<a href="\/docs\/about">/, "replaced outside code");
      assert.match(text, /Inline %MODE% and %BASE_URL%\./, `inline code, highlight: ${highlight}`);
      assert.match(text, /href="%BASE_URL%feed\.xml"/, `code block, highlight: ${highlight}`);
    }
  });

  test("Windows line endings (CRLF)", async () => {
    const page = [
      "---",
      "title: CRLF",
      "---",
      "# {{ page.title }}",
      "",
      "```liquid",
      "{{ page.url }}",
      "```",
      "",
      "Inline `{{ x }}` too.",
    ].join("\r\n");
    const root = await site({ "index.md": page });
    await buildSite(root);
    const html = await read(root, "index.html");
    assert.match(html, /<h1 id="crlf">CRLF<\/h1>/);
    assert.match(html, /<code class="language-liquid">\{\{ page.url \}\}\n<\/code>/);
    assert.match(html, /<code>\{\{ x \}\}<\/code>/);
  });

  test("build watch mode rebuilds changed, new and removed pages", async () => {
    const root = await site({
      "index.md":
        "{% for post in collections.blog %}{{ post.title }} {% endfor %}{{ data.site.name }}",
      "about.md": "# About",
      "blog/a.md": "---\ntitle: A\n---\nA",
      "_data/site.json": '{ "name": "One" }',
      "_layouts/base.liquid": "<html><body>{{ content }}</body></html>",
    });
    const watcher = await buildSite(root, {}, { build: { watch: {} } });
    const built = () =>
      new Promise((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error("no rebuild in 10s")), 10_000);
        const onEvent = (event) => {
          if (event.code !== "END" && event.code !== "ERROR") return;
          clearTimeout(timer);
          watcher.off("event", onEvent);
          resolve(event.code === "ERROR" ? event.error.errors[0] : null);
        };
        watcher.on("event", onEvent);
      });
    const change = async (file, content) => {
      await new Promise((resolve) => setTimeout(resolve, 200));
      const done = built();
      if (content === null) await fs.rm(path.join(root, file));
      else await writeFiles(root, { [file]: content });
      return done;
    };

    try {
      assert.equal(await built(), null);
      await change("about.md", "# About v2");
      assert.match(await read(root, "about.html"), /About v2/);
      await change("_layouts/base.liquid", '<html><body class="v2">{{ content }}</body></html>');
      assert.match(await read(root, "about.html"), /class="v2"/);
      await change("_data/site.json", '{ "name": "Two" }');
      assert.match(await read(root, "index.html"), /Two/);
      await change("blog/b.md", "---\ntitle: B\n---\nB");
      assert.match(await read(root, "blog/b.html"), /<p>B<\/p>/);
      assert.match(await read(root, "index.html"), /A B Two/, "the new post is in its collection");
      await change("new.md", "# New");
      assert.match(await read(root, "new.html"), /New/);
      // Vite keeps building its first entries, so Flux says to restart.
      const error = await change("about.md", null);
      assert.match(error?.message, /about\.html was removed\. Restart vite build --watch/);
    } finally {
      await watcher.close();
    }
  });

  test("build watch mode scans the whole site on each rebuild", async () => {
    // Only blog/ is watched: build watch mode doesn't see a new _data folder
    // or the public folder, but the next rebuild must.
    const root = await site({
      "blog/index.md": "Name: {{ data.site.name }}",
      "blog/post.md": "Post",
      "blog/other.md": "Other",
    });
    const watcher = await buildSite(root, {}, { build: { watch: {} } });
    const built = () =>
      new Promise((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error("no rebuild in 10s")), 10_000);
        const onEvent = (event) => {
          if (event.code !== "END" && event.code !== "ERROR") return;
          clearTimeout(timer);
          watcher.off("event", onEvent);
          resolve(event.code === "ERROR" ? (event.error.errors?.[0] ?? event.error) : null);
        };
        watcher.on("event", onEvent);
      });
    const edit = async (file, content) => {
      await new Promise((resolve) => setTimeout(resolve, 300));
      const done = built();
      await writeFiles(root, { [file]: content });
      return done;
    };

    try {
      assert.equal(await built(), null);
      await writeFiles(root, { "_data/site.json": '{ "name": "Flux" }' });
      assert.equal(await edit("blog/post.md", "Post v2"), null);
      assert.match(await read(root, "blog/index.html"), /Name: Flux/);

      await writeFiles(root, { "public/blog/other.html": "static" });
      const error = await edit("blog/post.md", "Post v3");
      assert.match(error?.message, /blog\/other\.md and public\/blog\/other\.html would both be/);
    } finally {
      await watcher.close();
    }
  });

  test("page URLs include Vite's base", async () => {
    const files = {
      "index.md":
        '{% for post in collections.blog %}<a href="{{ post.url }}">{{ post.title }}</a>{% endfor %} {{ page.url }}',
      "blog/post.md": "---\ntitle: Post\n---\n{{ page.url }}",
    };
    for (const [base, prefix] of [
      ["/docs/", "/docs"],
      ["https://example.com/docs/", "/docs"],
      ["./", ""],
    ]) {
      const root = await site(files);
      await buildSite(root, {}, { base });
      const index = await read(root, "index.html");
      assert.match(
        index,
        new RegExp(`<a href="${prefix}/blog/post">Post</a> ${prefix}/</p>`),
        base,
      );
      assert.match(
        await read(root, "blog/post.html"),
        new RegExp(`<p>${prefix}/blog/post</p>`),
        base,
      );
    }
  });

  test("gives headings GitHub-style ids, unique per page", async () => {
    const root = await site({
      "index.md": [
        "# Page URLs",
        "## Move `flux.config.js` to [Vite](https://vite.dev)",
        "## Intro",
        "## Intro",
        "### What's new?",
        "## Café déjà vu",
      ].join("\n\n"),
      "other.md": "## Intro",
    });
    await buildSite(root);
    const ids = [...(await read(root, "index.html")).matchAll(/<h\d id="([^"]*)"/g)].map(
      (m) => m[1],
    );
    assert.deepEqual(ids, [
      "page-urls",
      "move-fluxconfigjs-to-vite",
      "intro",
      "intro-1",
      "whats-new",
      "café-déjà-vu",
    ]);
    assert.match(await read(root, "other.html"), /<h2 id="intro">/, "counted per page");
  });

  test("uses the site's marked extensions", async () => {
    const root = await site({ "index.md": "Hello ==world==" });
    const highlightMarks = {
      extensions: [
        {
          name: "mark",
          level: "inline",
          start: (src) => src.indexOf("=="),
          tokenizer(src) {
            const match = /^==([^=]+)==/.exec(src);
            if (match) return { type: "mark", raw: match[0], text: match[1] };
          },
          renderer: (token) => `<mark>${token.text}</mark>`,
        },
      ],
    };
    await buildSite(root, { markdown: { extensions: [highlightMarks] } });
    assert.match(await read(root, "index.html"), /Hello <mark>world<\/mark>/);
  });

  test("runs extensions as marked would, including ones that keep state", async () => {
    // marked-footnote resets its state in walkTokens, which only marked.parse runs.
    const root = await site({
      "a.md": "One.[^1]\n\n[^1]: First note.",
      "b.md": "Two.[^1]\n\n[^1]: Second note.",
    });
    await buildSite(root, { markdown: { extensions: [markedFootnote()] } });
    assert.match(await read(root, "a.html"), /<li id="footnote-1">\s*<p>First note\./);
    assert.match(await read(root, "b.html"), /<li id="footnote-1">\s*<p>Second note\./);
  });

  test("includes drafts when asked", async () => {
    const drafts = await copyFixture();
    await buildSite(drafts, { drafts: true });
    assert.match(await read(drafts, "blog/_draft.html"), /Not published/);
  });
});

describe("site API", () => {
  const blog = {
    "index.md": "# Home",
    "about.md": "---\ntitle: About\n---\n# About",
    "blog/2025-08-15-first.md": "---\ntitle: First\ntags: [a, b]\n---\n**One** at {{ page.url }}",
    "blog/2025-08-20-second.md": "---\ntitle: Second\n---\nTwo, from [home](%BASE_URL%)",
    "_data/site.json": '{ "name": "My Blog" }',
    "_layouts/base.liquid": "<html><body>{{ content }}</body></html>",
  };

  /** Build with a plugin that calls getSite() in generateBundle. */
  async function buildWith(files, viteConfig, generateBundle) {
    const root = await site(files);
    const fluxPlugin = flux();
    await build({
      root,
      configFile: false,
      logLevel: "silent",
      ...viteConfig,
      plugins: [
        fluxPlugin,
        {
          name: "consumer",
          apply: "build",
          generateBundle(...args) {
            return generateBundle.call(this, fluxPlugin.api, ...args);
          },
        },
      ],
    });
    return root;
  }

  test("gives pages, collections and data, as templates see them", async () => {
    let result;
    await buildWith(blog, { base: "/docs/" }, async (api) => {
      result = await api.getSite();
    });
    const { pages, collections, data } = result;

    assert.deepEqual(
      pages.map((page) => page.url),
      ["/docs/about", "/docs/blog/first", "/docs/blog/second", "/docs/"],
    );
    assert.deepEqual(
      collections.blog.map((post) => post.title),
      ["Second", "First"],
      "newest first",
    );
    const first = collections.blog[1];
    assert.equal(first.inputPath, "blog/2025-08-15-first.md");
    assert.deepEqual(first.tags, ["a", "b"]);
    assert.ok(first.date instanceof Date);
    assert.equal(data.site.name, "My Blog");

    assert.equal(
      await first.content(),
      "<p><strong>One</strong> at /docs/blog/first</p>\n",
      "no layout",
    );
    assert.equal(first.content(), first.content(), "rendered once");
    assert.equal(JSON.stringify(first).includes("content"), false, "content() is not data");

    assert.throws(() => {
      first.title = "Changed";
    }, TypeError);
    assert.throws(() => {
      first.tags.push("c");
    }, TypeError);
    assert.throws(() => {
      data.site.name = "Changed";
    }, TypeError);
  });

  test("dates are copies: one plugin can't change another's", async () => {
    const files = {
      ...blog,
      "blog/2025-08-15-first.md":
        "---\ntitle: First\nupdated: 2025-09-01\nhistory: [2025-01-01]\n---\nOne",
    };
    let first;
    let again;
    await buildWith(files, {}, async (api) => {
      const post = (await api.getSite()).collections.blog[1];
      post.date.setUTCFullYear(1999);
      post.updated.setUTCFullYear(1999);
      post.history[0].setUTCFullYear(1999);
      first = post;
      again = (await api.getSite()).collections.blog[1];
    });
    for (const post of [first, again]) {
      assert.equal(post.date.toISOString(), "2025-08-15T00:00:00.000Z");
      assert.equal(post.updated.toISOString(), "2025-09-01T00:00:00.000Z");
      assert.equal(post.history[0].toISOString(), "2025-01-01T00:00:00.000Z");
    }
    assert.match(
      JSON.stringify(first),
      /"date":"2025-08-15T00:00:00\.000Z"/,
      "dates still serialize",
    );
  });

  test("frontmatter that refers to itself, through a YAML alias", async () => {
    const files = { "index.md": "---\nnode: &node\n  name: loop\n  self: *node\n---\nHi" };
    let node;
    await buildWith(files, {}, async (api) => {
      node = (await api.getSite()).pages[0].node;
    });
    assert.equal(node.self.self.name, "loop");
    assert.ok(Object.isFrozen(node));
  });

  test("an RSS feed with the feed library, as in the docs", async () => {
    const siteUrl = "https://example.com";
    const root = await buildWith(blog, { base: "/docs/" }, async function (api) {
      const { collections, data } = await api.getSite();
      const home = new URL(this.environment.config.base, siteUrl).href;
      const feed = new Feed({ title: data.site.name, id: home, link: home, copyright: "" });
      for (const post of collections.blog.slice(0, 20)) {
        const link = new URL(post.url, siteUrl).href;
        feed.addItem({
          title: post.title,
          id: link,
          link,
          date: post.date,
          content: (await post.content()).replaceAll("%BASE_URL%", home),
        });
      }
      this.emitFile({ type: "asset", fileName: "feed.xml", source: feed.rss2() });
    });

    const xml = await read(root, "feed.xml");
    assert.match(xml, /<title>My Blog<\/title>\s*<link>https:\/\/example\.com\/docs\/<\/link>/);
    assert.match(
      xml,
      /<link>https:\/\/example\.com\/docs\/blog\/second<\/link>[\s\S]*<link>https:\/\/example\.com\/docs\/blog\/first<\/link>/,
    );
    assert.match(
      xml,
      /<content:encoded><!\[CDATA\[<p><strong>One<\/strong> at \/docs\/blog\/first<\/p>/,
    );
    assert.match(xml, /Two, from <a href="https:\/\/example\.com\/docs\/">home<\/a>/);
  });

  test("works with the dev server, and sees changes", async () => {
    const root = await site(blog);
    const fluxPlugin = flux();
    const server = await createServer({
      root,
      configFile: false,
      logLevel: "silent",
      plugins: [fluxPlugin],
      server: { host: "127.0.0.1", port: 0 },
    });
    try {
      await server.listen();
      const before = await fluxPlugin.api.getSite();
      assert.equal(before.collections.blog.length, 2);
      assert.equal(await fluxPlugin.api.getSite(), before, "the same view until something changes");

      await writeFiles(root, { "blog/2025-09-01-third.md": "---\ntitle: Third\n---\nThree" });
      let after = before;
      for (let i = 0; i < 100 && after.collections.blog.length === 2; i++) {
        await new Promise((resolve) => setTimeout(resolve, 50));
        after = await fluxPlugin.api.getSite();
      }
      assert.equal(after.collections.blog[0].title, "Third");
    } finally {
      await server.close();
    }
  });

  test("in dev, edits to pages, layouts and data show without a restart", async () => {
    const root = await site({
      "index.md":
        "{% for post in collections.blog %}[{{ post.title }}] {% endfor %}{{ data.site.name }}",
      "blog/2025-01-01-a.md": "---\ntitle: A\n---\nAlpha",
      "blog/2025-02-01-b.md": "---\ntitle: B\n---\nBeta",
      "_data/site.json": '{ "name": "One" }',
      "_layouts/base.liquid": '<html><body class="v1">{{ content }}</body></html>',
    });
    const server = await createServer({
      root,
      configFile: false,
      logLevel: "silent",
      plugins: [flux()],
      server: { host: "127.0.0.1", port: 0 },
    });
    const shows = async (url, pattern) => {
      let body;
      for (let i = 0; i < 100; i++) {
        body = await (await fetch(new URL(url, server.resolvedUrls.local[0]))).text();
        if (pattern.test(body)) return;
        await new Promise((resolve) => setTimeout(resolve, 50));
      }
      assert.fail(`${url} never showed ${pattern}:\n${body}`);
    };
    try {
      await server.listen();
      await shows("/", /\[B\] \[A\] One/);

      // A new date moves A first in its collection.
      await writeFiles(root, {
        "blog/2025-01-01-a.md": "---\ntitle: A2\ndate: 2025-03-01\n---\nAlpha",
      });
      await shows("/", /\[A2\] \[B\] One/);
      await writeFiles(root, { "blog/2025-02-01-b.md": "---\ntitle: B\n---\nBeta, edited" });
      await shows("/blog/b", /Beta, edited/);
      await writeFiles(root, {
        "_layouts/base.liquid": '<html><body class="v2">{{ content }}</body></html>',
      });
      await shows("/blog/b", /class="v2"/);
      await writeFiles(root, { "_data/site.json": '{ "name": "Two" }' });
      await shows("/", /\[A2\] \[B\] Two/);
      // A draft isn't a page, and doesn't change the others.
      await writeFiles(root, { "blog/_c.md": "---\ntitle: C\n---\n" });
      await shows("/", /\[A2\] \[B\] Two/);
      assert.equal((await fetch(new URL("/blog/_c", server.resolvedUrls.local[0]))).status, 404);
    } finally {
      await server.close();
    }
  });

  test("says when it is called too early", async () => {
    await assert.rejects(flux().api.getSite(), /needs Vite's resolved config/);
  });
});

describe("errors are loud", () => {
  const fails = async (files, pattern) =>
    assert.rejects(buildSite(await site(files)), (error) => {
      assert.match(error.message, pattern);
      return true;
    });

  test("missing layout", () =>
    fails(
      { "index.md": "---\nlayout: missing\n---\nHi" },
      /Layout "missing" not found[\s\S]*in index\.md/,
    ));

  test("an input in the Vite config", async () => {
    const root = await site({ "index.md": "# Home", "other.html": "<p>Other</p>" });
    const input = path.join(root, "other.html");
    for (const config of [
      { input },
      { build: { rolldownOptions: { input } } },
      { build: { rollupOptions: { input } } },
    ]) {
      await assert.rejects(buildSite(root, {}, config), (error) => {
        assert.match(
          error.message,
          /Flux makes the build's entries from your content\. Remove input \(or build\.rolldownOptions\.input\)/,
        );
        return true;
      });
    }
  });

  test("build errors point to the content file, not the generated HTML", async () => {
    const root = await site({ "about.md": "---\nlayout: missing\n---\nHi" });
    await assert.rejects(buildSite(root), (error) => {
      // Vite wraps build errors in an aggregate with an errors list.
      assert.equal(error.errors[0].id, path.join(root, "about.md"));
      return true;
    });
  });

  test("no layout needed when there is no base layout", async () => {
    const root = await site({ "index.html": "<!doctype html><title>Plain</title><p>Hi</p>" });
    await buildSite(root);
    assert.match(await read(root, "index.html"), /<p>Hi<\/p>/);
  });

  test("frontmatter leaves no blank lines in the output", async () => {
    const root = await site({
      "index.html": "---\ntitle: Plain\nlayout: false\n---\n<!doctype html><title>Plain</title>",
    });
    await buildSite(root);
    assert.match(await read(root, "index.html"), /^<!doctype html>/);
  });

  test("two files with the same URL", () =>
    fails({ "about.md": "a", "about.html": "b" }, /same URL \/about: about\.html and about\.md/));

  test("a page and a public/ file with the same output", () =>
    fails(
      { "example.md": "# Example", "public/example.html": "<p>public</p>" },
      /example\.md and public\/example\.html would both be example\.html/,
    ));

  test("frontmatter fields that Flux sets", async () => {
    await fails(
      { "index.md": "---\nurl: /custom\n---\nHi" },
      /field "url" is reserved: Flux sets a page's URL[\s\S]*in index\.md/,
    );
    await fails(
      { "index.md": "---\ncontent: Text\n---\nHi" },
      /field "content" is reserved[\s\S]*in index\.md/,
    );
  });

  test("invalid JSON in _data", () =>
    fails(
      { "index.md": "Hi", "_data/site.json": "{ nope" },
      /Invalid JSON[\s\S]*_data\/site\.json/,
    ));

  test("Liquid syntax error names the page", () =>
    fails({ "index.md": "{% if %}" }, /in index\.md/));

  test("Liquid errors give the line in the file, after frontmatter and code", () =>
    fails(
      {
        "index.md": [
          "---", // 1
          "title: Lines", // 2
          "---", // 3
          "", // 4
          "```js", // 5
          "const a = 1;", // 6
          "const b = 2;", // 7
          "```", // 8
          "", // 9
          "Broken: {{ page.title | nope }}", // 10
        ].join("\n"),
      },
      /undefined filter: nope, line:10, col:9/,
    ));

  test("Liquid errors in HTML pages give the line in the file", () =>
    fails({ "index.html": "---\ntitle: Lines\n---\n<p>ok</p>\n{% if %}" }, /line:5, col:6/));

  test("unknown Liquid filter", () =>
    fails({ "index.md": "{{ 'x' | nope }}" }, /undefined filter: nope/));

  test("invalid date", () =>
    fails({ "index.md": "---\ndate: someday\n---\nHi" }, /Invalid date "someday"/));

  test("no pages", () => fails({ "README.md": "# Only a readme" }, /No pages found/));

  test("an old flux.config.js, whose options would be ignored", () =>
    fails(
      { "index.md": "Hi", "flux.config.js": "export default {}" },
      /flux\.config\.js is no longer used\. Move its options into vite\.config\.js/,
    ));
});

describe("Shiki is optional", () => {
  // Build in a separate Node process where Shiki can't be imported.
  const buildWithoutShiki = (root, options) =>
    promisify(execFile)(process.execPath, [
      "--import",
      fileURLToPath(new URL("./helpers/without-shiki.mjs", import.meta.url)),
      "--input-type=module",
      "-e",
      `
        import { build } from ${JSON.stringify(import.meta.resolve("vite"))};
        import { flux } from ${JSON.stringify(new URL("../src/index.mjs", import.meta.url).href)};
        await build({
          root: ${JSON.stringify(root)},
          configFile: false,
          logLevel: "silent",
          plugins: [flux(${JSON.stringify(options)})],
        });
      `,
    ]);

  test("sites without highlighting don't need it", async () => {
    const root = await site({ "index.md": "```js\nconst a = 1;\n```" });
    await buildWithoutShiki(root, {});
    assert.match(await read(root, "index.html"), /<code class="language-js">/);
  });

  test("highlighting without Shiki says how to install it, even with no code", async () => {
    const root = await site({ "index.md": "No code here" });
    await assert.rejects(buildWithoutShiki(root, { markdown: { highlight: true } }), (error) => {
      assert.match(error.stderr, /needs Shiki\. Install it: npm install --save-dev shiki/);
      return true;
    });
  });
});

for (const viteBase of ["/", "/docs/"]) {
  describe(`dev server with Vite's features, base ${viteBase}`, () => {
    let server;
    let origin;
    const url = (path) => viteBase.slice(0, -1) + path;
    const get = async (path) => {
      const res = await fetch(new URL(path, origin), { redirect: "manual" });
      return { status: res.status, location: res.headers.get("location"), body: await res.text() };
    };

    before(async () => {
      const root = await site({
        "index.md": "# Home",
        "about.md": "# About",
        "contact.html": "---\ntitle: Contact\n---\n<h1>{{ page.title }}</h1>",
        "blog/index.md": "# Blog",
        "blog/post.md": '# Post\n\n<script type="module">\n  import "./demo.js";\n</script>',
        "blog/demo.js": "console.log('demo');",
        "_draft.html": "---\ntitle: Draft\n---\n<p>draft</p>",
        "_layouts/base.html": "<!doctype html><html><body>{{ content }}</body></html>",
      });
      server = await createServer({
        root,
        base: viteBase,
        configFile: false,
        logLevel: "silent",
        plugins: [flux()],
        server: { host: "127.0.0.1" },
      });
      await server.listen();
      origin = new URL(server.resolvedUrls.local[0]).origin;
    });

    after(() => server?.close());

    test("serves pages under the base, and redirects to their URLs", async () => {
      for (const path of ["/", "/about", "/contact", "/blog/", "/blog/post"]) {
        const { status, body } = await get(url(path));
        assert.equal(status, 200, path);
        assert.doesNotMatch(body, /title: |\{\{/, `${path} is rendered`);
      }
      assert.match((await get(url("/contact"))).body, /<h1>Contact<\/h1>/);
      for (const [from, to] of [
        ["/contact.html", "/contact"],
        ["/blog", "/blog/"],
        ["/about/?x=1", "/about?x=1"],
      ]) {
        const { status, location } = await get(url(from));
        assert.equal(status, 302, from);
        assert.equal(location, url(to), from);
      }
      if (viteBase !== "/") assert.equal((await get("/about")).status, 404, "outside the base");
    });

    test("inline module scripts import from the page's folder", async () => {
      const { body } = await get(url("/blog/post"));
      const src = body.match(/<script type="module" src="([^"]*html-proxy[^"]*)"/)?.[1];
      assert.ok(src, "Vite moved the inline script to a module");
      const proxy = await get(src.replaceAll("&amp;", "&"));
      assert.equal(proxy.status, 200);
      assert.match(proxy.body, new RegExp(`import "${url("/blog/demo.js")}"`));
    });

    test("leaves module requests to Vite: ?raw gives the source", async () => {
      const { status, body } = await get(url("/contact.html?raw&import"));
      assert.equal(status, 200);
      assert.match(body, /^export default ".*title: Contact/);
    });

    test("does not serve drafts or templates as files", async () => {
      for (const path of ["/_draft.html", "/_draft", "/_layouts/base.html"]) {
        assert.equal((await get(url(path))).status, 404, path);
      }
    });
  });
}

describe("dev server", () => {
  let server;
  let base;

  before(async () => {
    const root = await copyFixture();
    server = await createServer({
      root,
      configFile: false,
      logLevel: "silent",
      plugins: [flux()],
      server: { host: "127.0.0.1" },
    });
    await server.listen();
    base = server.resolvedUrls.local[0];
  });

  after(() => server?.close());

  const get = async (url) => {
    const res = await fetch(new URL(url, base));
    return { status: res.status, body: await res.text() };
  };

  /** Wait up to 5 seconds for the file watcher to pick up a change. */
  const until = async (url, status) => {
    let res;
    for (let i = 0; i < 100; i++) {
      res = await get(url);
      if (res.status === status) return res;
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
    assert.fail(`${url} returned ${res.status}, expected ${status}`);
  };

  test("serves pages at the same URLs as the build", async () => {
    for (const url of ["/", "/about", "/blog/", "/blog/welcome", "/blog/second", "/code"]) {
      const { status, body } = await get(url);
      assert.equal(status, 200, url);
      assert.match(body, /\/@vite\/client/, `${url} has the live reload client`);
    }
  });

  test("redirects other forms of a URL to the page's URL, as hosts do", async () => {
    for (const [from, to] of [
      ["/about/", "/about"],
      ["/about.html", "/about"],
      ["/blog", "/blog/"],
      ["/blog/index.html", "/blog/"],
      ["/blog?page=2", "/blog/?page=2"],
    ]) {
      const res = await fetch(new URL(from, base), { redirect: "manual" });
      assert.equal(res.status, 302, from);
      assert.equal(res.headers.get("location"), to, from);
    }
  });

  test("does not serve drafts or README.md", async () => {
    assert.equal((await get("/blog/_draft")).status, 404);
    assert.equal((await get("/README")).status, 404);
  });

  test("serves public/ as-is", async () => {
    assert.equal((await get("/raw.html")).body.trim(), "<p>{{ not liquid }}</p>");
  });

  test("sees new pages without a restart", async () => {
    await writeFiles(server.config.root, { "new.md": "---\ntitle: New\n---\nFresh" });
    await until("/new", 200);
  });

  test("shows page errors in Vite's error overlay, naming the file", async () => {
    const root = server.config.root;
    await writeFiles(root, { "broken.md": "---\nlayout: nope\n---\nHi" });
    const { body } = await until("/broken", 500);
    assert.match(body, /ErrorOverlay/);
    assert.match(body, /Layout \\"nope\\" not found/);
    assert.ok(
      body.includes(JSON.stringify(path.join(root, "broken.md"))),
      "overlay names the file",
    );

    await writeFiles(root, { "broken.md": "---\nlayout: false\n---\nFixed" });
    await until("/broken", 200);
  });

  test("a broken site still serves Vite's client and assets", async () => {
    const root = server.config.root;
    await writeFiles(root, { "_data/bad.json": "{ nope" });
    const { body } = await until("/", 500);
    assert.match(body, /Invalid JSON/);
    assert.equal((await get("/@vite/client")).status, 200);
    assert.equal((await get("/assets/css/main.css")).status, 200);

    await fs.rm(path.join(root, "_data/bad.json"));
    await until("/", 200);
  });
});

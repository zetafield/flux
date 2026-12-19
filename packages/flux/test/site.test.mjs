// The scanner on its own, without Vite: which files are pages, what each
// page looks like, the collections and the global data.

import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { after, describe, test } from "node:test";
import { FluxError } from "../src/errors.mjs";
import { setImmediate } from "node:timers/promises";
import {
  buildSite,
  createScanner,
  discoverPages,
  loadData,
  readPages,
  scanSite,
} from "../src/site.mjs";

const tempDirs = [];
after(() => Promise.all(tempDirs.map((dir) => fs.rm(dir, { recursive: true, force: true }))));

async function site(files) {
  const root = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), "flux-site-")));
  tempDirs.push(root);
  await writeFiles(root, files);
  return root;
}

/** Writes files; null removes one. */
async function writeFiles(root, files) {
  for (const [file, content] of Object.entries(files)) {
    const target = path.join(root, file);
    if (content === null) {
      await fs.rm(target);
    } else {
      await fs.mkdir(path.dirname(target), { recursive: true });
      await fs.writeFile(target, content);
    }
  }
}

/** Two site models are the same: pages, URLs, data and collections. */
function assertSameSite(actual, expected) {
  assert.deepEqual(actual, expected);
}

const urls = (pages) => pages.map((page) => page.url);
const inputPaths = (list) => list.map((item) => item.inputPath);

/** The FluxError the scan fails with. */
async function scanError(options) {
  const error = await scanSite(options).then(
    () => assert.fail("the scan should fail"),
    (error) => error,
  );
  assert.ok(error instanceof FluxError, `a FluxError, not ${error}`);
  return error;
}

describe("discovery", () => {
  test("finds Markdown and HTML pages in every folder, sorted", async () => {
    const root = await site({
      "index.md": "",
      "b.html": "",
      "a.md": "",
      "blog/post.md": "",
      "blog/deep/nested/page.html": "",
      "notes.txt": "",
      "style.css": "",
    });
    assert.deepEqual(await discoverPages({ root }), [
      "a.md",
      "b.html",
      "blog/deep/nested/page.html",
      "blog/post.md",
      "index.md",
    ]);
  });

  test("leaves out what isn't a page", async () => {
    const root = await site({
      "index.md": "",
      "README.md": "",
      "AGENTS.md": "",
      "CLAUDE.md": "",
      "docs/AGENTS.md": "",
      "docs/CLAUDE.md": "",
      "docs/README.md": "",
      "_layouts/base.html": "",
      "blog/_partials/card.html": "",
      "node_modules/pkg/readme.md": "",
      "blog/node_modules/pkg/page.html": "",
      "public/static.html": "",
      "dist/index.html": "",
      "drafts-folder/kept.md": "",
      "notes/private.md": "",
    });
    const pages = await discoverPages({
      root,
      publicDir: path.join(root, "public"),
      outDir: path.join(root, "dist"),
      ignore: ["notes/**"],
    });
    // Only the project docs at the root are left out.
    assert.deepEqual(pages, [
      "docs/AGENTS.md",
      "docs/CLAUDE.md",
      "docs/README.md",
      "drafts-folder/kept.md",
      "index.md",
    ]);
  });

  test("public and output folders outside the project change nothing", async () => {
    const root = await site({ "index.md": "", "public/page.md": "" });
    const pages = await discoverPages({
      root,
      publicDir: path.join(os.tmpdir(), "elsewhere-public"),
      outDir: path.join(os.tmpdir(), "elsewhere-dist"),
    });
    assert.deepEqual(pages, ["index.md", "public/page.md"]);
  });

  test("drafts, files starting with _, only when asked for", async () => {
    const root = await site({ "index.md": "", "_draft.md": "", "blog/_wip.html": "" });
    assert.deepEqual(await discoverPages({ root }), ["index.md"]);
    assert.deepEqual(await discoverPages({ root, drafts: true }), [
      "_draft.md",
      "blog/_wip.html",
      "index.md",
    ]);
  });
});

describe("pages", () => {
  test("URLs and output paths come from the file path", async () => {
    const root = await site({
      "index.md": "",
      "about.html": "",
      "blog/index.md": "",
      "blog/2025-01-02-hello.md": "",
      "docs/guide/start.md": "",
    });
    const { pages } = await scanSite({ root });
    assert.deepEqual(
      pages.map(({ inputPath, url, outputPath, type }) => ({ inputPath, url, outputPath, type })),
      [
        { inputPath: "about.html", url: "/about", outputPath: "about.html", type: "html" },
        {
          inputPath: "blog/2025-01-02-hello.md",
          url: "/blog/hello",
          outputPath: "blog/hello.html",
          type: "markdown",
        },
        {
          inputPath: "blog/index.md",
          url: "/blog/",
          outputPath: "blog/index.html",
          type: "markdown",
        },
        {
          inputPath: "docs/guide/start.md",
          url: "/docs/guide/start",
          outputPath: "docs/guide/start.html",
          type: "markdown",
        },
        { inputPath: "index.md", url: "/", outputPath: "index.html", type: "markdown" },
      ],
    );
    assert.equal(pages[0].file, path.join(root, "about.html"));
  });

  test("the base is in the URLs templates see, not in routing", async () => {
    const root = await site({ "index.md": "", "blog/post.md": "" });
    for (const base of ["/", "/docs/"]) {
      const { pages, byUrl } = await scanSite({ root, base });
      const prefix = base.slice(0, -1);
      assert.deepEqual(urls(pages), ["/blog/post", "/"]);
      assert.deepEqual(
        pages.map((page) => page.data.url),
        [`${prefix}/blog/post`, `${prefix}/`],
      );
      assert.deepEqual([...byUrl.keys()], ["/blog/post", "/"]);
    }
  });

  test("frontmatter becomes the page's data, with url, date and inputPath", async () => {
    const root = await site({
      "blog/2025-03-04-post.md": "---\ntitle: Post\ntags: [a, b]\n---\nBody\n",
    });
    const [page] = (await scanSite({ root, base: "/docs/" })).pages;
    assert.deepEqual(page.data, {
      title: "Post",
      tags: ["a", "b"],
      url: "/docs/blog/post",
      date: new Date("2025-03-04T00:00:00Z"),
      inputPath: "blog/2025-03-04-post.md",
    });
    assert.equal(page.body, "Body\n");
    assert.equal(page.bodyOffset, 4, "lines before the body");
  });

  test("a date in the frontmatter wins over the file name's", async () => {
    const root = await site({
      "2025-01-01-a.md": "---\ndate: 2024-06-30\n---\n",
      "b.md": '---\ndate: "2023-02-03T10:00:00Z"\n---\n',
      "c.md": "no date",
    });
    const { pages } = await scanSite({ root });
    assert.deepEqual(
      pages.map((page) => page.data.date),
      [new Date("2024-06-30T00:00:00Z"), new Date("2023-02-03T10:00:00Z"), undefined],
    );
  });

  test("Windows line endings read as \\n", async () => {
    const root = await site({ "index.md": "---\r\ntitle: Hi\r\n---\r\nOne\r\nTwo\r\n" });
    const [page] = (await scanSite({ root })).pages;
    assert.equal(page.data.title, "Hi");
    assert.equal(page.body, "One\nTwo\n");
    assert.equal(page.bodyOffset, 3);
  });

  test("frontmatter errors name the file", async () => {
    const cases = [
      ["---\ntitle: [unclosed\n---\n", /^Invalid frontmatter: /],
      [
        "---\nurl: /elsewhere\n---\n",
        /The frontmatter field "url" is reserved: Flux sets a page's URL/,
      ],
      ["---\ninputPath: x\n---\n", /The frontmatter field "inputPath" is reserved/],
      ["---\ncontent: x\n---\n", /The frontmatter field "content" is reserved/],
      ["---\ndate: someday\n---\n", /^Invalid date "someday"/],
    ];
    for (const [source, message] of cases) {
      const root = await site({ "index.md": "", "blog/page.md": source });
      const error = await scanError({ root });
      assert.match(error.message, message);
      assert.equal(error.file, "blog/page.md");
      assert.match(error.message, /\n {2}in blog\/page\.md$/);
    }
  });
});

describe("collections", () => {
  test("all, root and one per top folder; a folder's index isn't in it", async () => {
    const root = await site({
      "index.md": "",
      "about.md": "",
      "blog/index.md": "",
      "blog/2025-01-01-first.md": "",
      "blog/2025-02-01-second.md": "",
      "blog/2024/old.md": "---\ndate: 2024-05-05\n---\n",
      "docs/index.html": "",
      "docs/setup.md": "",
    });
    const { collections, pages } = await scanSite({ root });
    assert.deepEqual(Object.keys(collections).sort(), ["all", "blog", "docs", "root"]);
    assert.deepEqual(inputPaths(collections.root), ["about.md", "index.md"]);
    assert.deepEqual(inputPaths(collections.blog), [
      "blog/2025-02-01-second.md",
      "blog/2025-01-01-first.md",
      "blog/2024/old.md",
    ]);
    assert.deepEqual(inputPaths(collections.docs), ["docs/setup.md"]);
    assert.equal(collections.all.length, pages.length);
    assert.ok(collections.all.includes(pages.find((page) => page.url === "/blog/").data));
    const second = pages.find((page) => page.inputPath === "blog/2025-02-01-second.md");
    assert.equal(collections.blog[0], second.data, "collections hold the pages' data objects");
  });

  test("newest first; the same date or no date in file order", async () => {
    const root = await site({
      "posts/b.md": "---\ndate: 2025-01-01\n---\n",
      "posts/a.md": "---\ndate: 2025-01-01\n---\n",
      "posts/z-undated.md": "",
      "posts/c.md": "---\ndate: 2025-06-01\n---\n",
      "posts/m-undated.md": "",
    });
    const { collections } = await scanSite({ root });
    assert.deepEqual(inputPaths(collections.posts), [
      "posts/c.md",
      "posts/a.md",
      "posts/b.md",
      "posts/m-undated.md",
      "posts/z-undated.md",
    ]);
  });

  test("all and root are reserved folder names", async () => {
    for (const folder of ["all", "root"]) {
      const root = await site({ "index.md": "", [`${folder}/page.md`]: "" });
      const error = await scanError({ root });
      assert.match(error.message, new RegExp(`The folder name "${folder}" is reserved`));
      assert.equal(error.file, `${folder}/page.md`);
    }
  });
});

describe("global data", () => {
  test("each JSON file in _data, nested by folder", async () => {
    const root = await site({
      "index.md": "",
      "_data/site.json": '{"name": "Flux"}',
      "_data/blog/authors.json": '{"ada": {"name": "Ada"}}',
      "_data/blog/tags/list.json": '["a", "b"]',
      "_data/notes.txt": "ignored",
    });
    assert.deepEqual((await scanSite({ root })).data, {
      site: { name: "Flux" },
      blog: { authors: { ada: { name: "Ada" } }, tags: { list: ["a", "b"] } },
    });
  });

  test("no _data folder is no data", async () => {
    const root = await site({ "index.md": "" });
    assert.deepEqual(await loadData(root), {});
  });

  test("invalid JSON names the file", async () => {
    const root = await site({ "index.md": "", "_data/blog/bad.json": "{nope" });
    const error = await scanError({ root });
    assert.match(error.message, /^Invalid JSON: /);
    assert.equal(error.file, "_data/blog/bad.json");
  });
});

describe("clashes", () => {
  test("two files for the same URL", async () => {
    const cases = [
      [{ "about.md": "", "about.html": "" }, "/about", "about.html and about.md"],
      [
        { "blog/2025-01-01-post.md": "", "blog/post.md": "" },
        "/blog/post",
        "blog/2025-01-01-post.md and blog/post.md",
      ],
    ];
    for (const [files, url, which] of cases) {
      const root = await site(files);
      const error = await scanError({ root });
      assert.equal(error.message, `Two files map to the same URL ${url}: ${which}`);
    }
  });

  test("a page and a file in public with the same output path", async () => {
    const root = await site({ "index.md": "", "blog/post.md": "", "public/blog/post.html": "" });
    const error = await scanError({ root, publicDir: path.join(root, "public") });
    assert.equal(
      error.message,
      "blog/post.md and public/blog/post.html would both be blog/post.html. Rename or remove one.",
    );
  });

  test("buildSite checks pages it's given for clashes", async () => {
    const root = await site({ "a.html": "", "a.md": "" });
    const pages = ["a.html", "a.md"].map((file) => ({
      url: "/a",
      inputPath: file,
      outputPath: "a.html",
    }));
    assert.throws(
      () => buildSite({ root }, pages, {}),
      /^FluxError: Two files map to the same URL \/a/,
    );
  });

  test("a scan stops at the first error: fixing it shows the next", async () => {
    // Each invalid frontmatter is used once in this file: gray-matter keeps
    // what it parsed, by content, for the life of the process.
    const cases = [
      [{ "a.html": "" }, {}],
      [{ "public/a.html": "" }, { publicDir: "public" }],
    ];
    for (const [clash, extra] of cases) {
      const invalid = `---\ntitle: [after a clash with ${Object.keys(clash)[0]}\n---\n`;
      const root = await site({ ...clash, "a.md": "", "b.md": invalid });
      const options = { root, ...extra };
      if (options.publicDir) options.publicDir = path.join(root, options.publicDir);

      assert.match((await scanError(options)).message, /would both be a\.html|same URL \/a/);
      await writeFiles(root, { [Object.keys(clash)[0]]: null });
      const error = await scanError(options);
      assert.match(error.message, /^Invalid frontmatter: /);
      assert.equal(error.file, "b.md");
    }
  });

  test("errors come in file order, and before data errors", async () => {
    // a.html and a.md clash; b.md, after them, has bad frontmatter.
    let root = await site({ "a.html": "", "a.md": "", "b.md": "---\nurl: x\n---\n" });
    assert.match((await scanError({ root })).message, /^Two files map to the same URL \/a:/);

    // The other way round: the bad frontmatter comes first.
    root = await site({ "0.md": "---\nurl: x\n---\n", "a.html": "", "a.md": "" });
    assert.match((await scanError({ root })).message, /reserved/);

    // A clash with public is reported before a later page's error.
    root = await site({ "a.md": "", "b.md": "---\nurl: x\n---\n", "public/a.html": "" });
    assert.match(
      (await scanError({ root, publicDir: path.join(root, "public") })).message,
      /would both be a\.html/,
    );

    // Clashes between pages before invalid JSON, and invalid JSON before
    // reserved folder names.
    root = await site({ "a.html": "", "a.md": "", "_data/bad.json": "{" });
    assert.match((await scanError({ root })).message, /^Two files map to the same URL/);
    root = await site({ "all/page.md": "", "_data/bad.json": "{" });
    assert.match((await scanError({ root })).message, /^Invalid JSON/);
  });
});

describe("the steps of a scan", () => {
  test("buildSite makes the same site from pages already read, without reading them again", async () => {
    const root = await site({
      "index.md": "---\ntitle: Home\n---\n",
      "blog/2025-01-01-a.md": "A",
      "blog/2025-02-01-b.md": "B",
      "_data/site.json": '{"name": "Flux"}',
    });
    const options = { root, base: "/docs/", publicDir: path.join(root, "public") };
    const fresh = await scanSite(options);

    const { pages, byUrl } = await readPages(options, await discoverPages(options));
    const data = await loadData(root);
    await fs.rm(path.join(root, "blog"), { recursive: true });
    assertSameSite(buildSite(options, pages, data, byUrl), fresh);
    // Without the index from readPages, buildSite makes it.
    assertSameSite(buildSite(options, pages, data), fresh);
  });

  test("readPages keeps file order and reads more than 100 pages", async () => {
    const files = {};
    for (let i = 0; i < 250; i++) files[`posts/${String(i).padStart(3, "0")}.md`] = `# ${i}`;
    const root = await site(files);
    const paths = await discoverPages({ root });
    const { pages, byUrl } = await readPages({ root }, paths);
    assert.deepEqual(inputPaths(pages), paths);
    assert.equal(pages[249].body, "# 249");
    assert.equal(byUrl.size, 250);
    assert.equal(byUrl.get("/posts/249"), pages[249]);
  });
});

describe("repeat scans", () => {
  test("each scan sees the files as they are now", async () => {
    const root = await site({
      "index.md": "---\ntitle: Home\n---\n",
      "blog/2025-01-01-a.md": "---\ntitle: A\n---\n",
      "blog/2025-02-01-b.md": "---\ntitle: B\n---\n",
      "_data/site.json": '{"name": "Before"}',
    });
    const options = { root };
    const first = await scanSite(options);
    assert.deepEqual(
      first.collections.blog.map((post) => post.title),
      ["B", "A"],
    );

    await writeFiles(root, {
      "blog/2025-01-01-a.md": "---\ntitle: A, edited\ndate: 2025-03-01\n---\n",
      "blog/2025-02-01-b.md": null,
      "blog/2025-01-15-c.md": "---\ntitle: C\n---\n",
      "_data/site.json": '{"name": "After"}',
    });
    const second = await scanSite(options);
    assert.deepEqual(
      second.collections.blog.map((post) => post.title),
      ["A, edited", "C"],
    );
    assert.deepEqual(urls(second.pages), ["/blog/a", "/blog/c", "/"]);
    assert.equal(second.byUrl.has("/blog/b"), false);
    assert.deepEqual(second.data, { site: { name: "After" } });
    assert.equal(first.data.site.name, "Before", "an earlier site model doesn't change");

    // The same as a scan of a project that always had these files.
    const copy = await site({
      "index.md": "---\ntitle: Home\n---\n",
      "blog/2025-01-01-a.md": "---\ntitle: A, edited\ndate: 2025-03-01\n---\n",
      "blog/2025-01-15-c.md": "---\ntitle: C\n---\n",
      "_data/site.json": '{"name": "After"}',
    });
    const fromScratch = await scanSite({ root: copy });
    assertSameSite(relocate(second, root), relocate(fromScratch, copy));
  });

  test("scanning twice without changes gives the same site", async () => {
    const root = await site({
      "index.md": "",
      "blog/2025-01-01-a.md": "A",
      "_data/site.json": "{}",
    });
    assertSameSite(await scanSite({ root }), await scanSite({ root }));
  });
});

describe("gray-matter's cache", () => {
  test("the same invalid frontmatter fails every scan", async () => {
    const root = await site({ "index.md": "---\ntitle: [fails every time\n---\n" });
    for (let i = 0; i < 3; i++) {
      assert.match((await scanError({ root })).message, /^Invalid frontmatter: /);
    }
  });
});

describe("incremental scans (createScanner)", () => {
  const start = {
    "index.md": "---\ntitle: Home\n---\n",
    "about.html": "---\ntitle: About\n---\n<p>About</p>",
    "blog/index.md": "---\ntitle: Blog\n---\n",
    "blog/2025-01-01-a.md": "---\ntitle: A\n---\nA",
    "blog/2025-02-01-b.md": "---\ntitle: B\n---\nB",
    "docs/guide.md": "---\ntitle: Guide\n---\n",
    "_data/site.json": '{"name": "One"}',
    "_layouts/base.liquid": "{{ content }}",
    "public/robots.txt": "",
  };

  /** A project with a scanner, and a way to change it as the watcher reports. */
  async function project(files = start, extra = {}) {
    const root = await site(files);
    const options = {
      root,
      publicDir: path.join(root, "public"),
      outDir: path.join(root, "dist"),
      ...extra,
    };
    const scanner = createScanner(options);
    return {
      root,
      options,
      scanner,
      /** Write (or with null, remove) files and report each change. */
      async change(changes) {
        for (const [file, content] of Object.entries(changes)) {
          await writeFiles(root, { [file]: content });
          scanner.change(path.join(root, file));
        }
      },
      /** The scanner's site, which must be the same as a fresh scan's. */
      async scan() {
        const site = await scanner.scan();
        assertSameSite(site, await scanSite(options));
        return site;
      },
      /** The scanner fails as a fresh scan does. */
      async fails() {
        const error = await scanner.scan().then(
          () => assert.fail("the scan should fail"),
          (error) => error,
        );
        const fresh = await scanError(options);
        assert.equal(error.message, fresh.message);
        return error;
      },
    };
  }

  test("an edit reads that page again and reuses the others and the data", async () => {
    const { change, scan } = await project();
    const before = await scan();
    await change({ "blog/2025-01-01-a.md": "---\ntitle: A, edited\n---\nA2" });
    const after = await scan();

    for (const [i, page] of after.pages.entries()) {
      if (page.inputPath === "blog/2025-01-01-a.md") {
        assert.notEqual(page, before.pages[i]);
        assert.equal(page.data.title, "A, edited");
      } else {
        assert.equal(page, before.pages[i], `${page.inputPath} is reused`);
      }
    }
    assert.equal(after.data, before.data, "the data isn't loaded again");
  });

  test("nothing that changes the site model gives the same site", async () => {
    const { change, scan, scanner } = await project();
    const before = await scan();
    await change({ "_layouts/base.liquid": "<main>{{ content }}</main>" });
    await change({ "_includes/new.liquid": "new" });
    await change({ "blog/_draft.md": "draft" });
    await change({ "README.md": "readme" });
    await change({ "notes.txt": "text" });
    assert.equal(await scan(), before);
    assert.equal(await scanner.scan(), before, "and again, with no changes");
  });

  test("every change gives the same site as a fresh scan", async () => {
    const { change, scan } = await project();
    await scan();
    const steps = [
      // Frontmatter that moves a post to the front of its collection.
      { "blog/2025-01-01-a.md": "---\ntitle: A\ndate: 2025-12-01\n---\nA" },
      // A new page, in a new collection, then removed.
      { "notes/2025-03-01-n.md": "---\ntitle: N\n---\n" },
      { "notes/2025-03-01-n.md": null },
      // A rename.
      { "docs/guide.md": null, "docs/start.md": "---\ntitle: Guide\n---\n" },
      // Data: changed, added and removed.
      { "_data/site.json": '{"name": "Two"}' },
      { "_data/blog/authors.json": '{"ada": {"name": "Ada"}}' },
      { "_data/blog/authors.json": null },
      // An HTML page and Windows line endings.
      { "about.html": "---\r\ntitle: About us\r\n---\r\n<p>Us</p>" },
      // Several changes at once.
      {
        "blog/2025-02-01-b.md": "---\ntitle: B2\n---\n",
        "blog/2025-03-01-c.md": "---\ntitle: C\n---\n",
        "_data/site.json": '{"name": "Three"}',
      },
    ];
    for (const step of steps) {
      await change(step);
      await scan();
    }
  });

  test("drafts and ignored files, as the options say", async () => {
    const drafts = await project(start, { drafts: true, ignore: ["docs/**"] });
    await drafts.scan();
    await drafts.change({ "blog/_draft.md": "---\ntitle: Draft\n---\n" });
    assert.ok((await drafts.scan()).byUrl.has("/blog/_draft"));
    await drafts.change({ "docs/guide.md": "---\ntitle: Ignored\n---\n" });
    await drafts.change({ "docs/new.md": "new" });
    assert.equal((await drafts.scan()).byUrl.has("/docs/new"), false);
  });

  test("new and removed files are found from the file system", async () => {
    const { change, scan, scanner, root } = await project();
    await scan();
    await change({ "new.md": "---\ntitle: New\n---\n" });
    assert.ok((await scan()).byUrl.has("/new"));
    await change({ "new.md": null });
    assert.equal((await scan()).byUrl.has("/new"), false);

    // Removed and written again before the next scan: read again.
    await writeFiles(root, { "index.md": null });
    scanner.change(path.join(root, "index.md"));
    await writeFiles(root, { "index.md": "---\ntitle: Home again\n---\n" });
    scanner.change(path.join(root, "index.md"));
    assert.equal((await scan()).byUrl.get("/").data.title, "Home again");
  });

  test("errors are the same as a fresh scan's, until fixed", async () => {
    const { change, scan, fails, scanner } = await project();
    await scan();

    const invalid = "---\ntitle: [an edit that breaks\n---\n";
    await change({ "blog/2025-01-01-a.md": invalid });
    assert.equal((await fails()).file, "blog/2025-01-01-a.md");
    // A failed scan keeps nothing: with no new changes, it fails again.
    await fails();
    await change({ "blog/2025-01-01-a.md": "---\ntitle: A\n---\n" });
    await scan();
    // The same broken content again fails again.
    await change({ "blog/2025-01-01-a.md": invalid });
    await fails();
    await change({ "blog/2025-01-01-a.md": "---\ntitle: A\n---\n" });

    // A new file that clashes with a page, then removed.
    await change({ "about.md": "" });
    assert.match((await fails()).message, /^Two files map to the same URL \/about/);
    await change({ "about.md": null });
    await scan();

    // Invalid JSON in _data, then fixed.
    await change({ "_data/site.json": "{" });
    assert.match((await fails()).message, /^Invalid JSON/);
    await change({ "_data/site.json": '{"name": "Fixed"}' });
    assert.equal((await scan()).data.site.name, "Fixed");

    // A reserved folder name.
    await change({ "all/page.md": "" });
    assert.match((await fails()).message, /reserved for the built-in collections/);
    await change({ "all/page.md": null });
    await scan();
    assert.equal((await scanner.scan()).byUrl.has("/all/page"), false);
  });

  test("a file in public that clashes with a page, then removed", async () => {
    const { change, scan, fails } = await project();
    await scan();
    await change({ "public/about.html": "static" });
    assert.match((await fails()).message, /about\.html and public\/about\.html would both be/);
    await change({ "public/about.html": null });
    await scan();
  });

  test("a change during a scan is in the next one", async () => {
    const files = { ...start };
    for (let i = 0; i < 1000; i++) files[`posts/${String(i).padStart(4, "0")}.md`] = `# ${i}`;
    const { root, options, scanner, change } = await project(files);
    await scanner.scan();

    await change({ "posts/0500.md": "---\ntitle: First\n---\n" });
    let firstDone = false;
    const first = scanner.scan().then((site) => ((firstDone = true), site));
    // The scan reads pages in batches of 100, letting other work run between.
    await setImmediate();
    assert.equal(firstDone, false, "the first scan is still running");
    // Synchronously, so the first scan can't finish in between.
    writeFileSync(path.join(root, "posts/0999.md"), "---\ntitle: During\n---\n");
    scanner.change(path.join(root, "posts/0999.md"));
    const second = scanner.scan();

    const before = await first;
    assert.equal(before.byUrl.get("/posts/0500").data.title, "First");
    assert.equal(before.byUrl.get("/posts/0999").body, "# 999", "the first scan's snapshot");
    const after = await second;
    assert.equal(after.byUrl.get("/posts/0500").data.title, "First", "the second has both edits");
    assert.equal(after.byUrl.get("/posts/0999").data.title, "During");
    assertSameSite(after, await scanSite(options));
  });

  test("a page replaced by a folder of the same name", async () => {
    const { root, scanner, scan } = await project();
    await scan();
    await fs.rm(path.join(root, "docs/guide.md"));
    await fs.mkdir(path.join(root, "docs/guide.md"));
    scanner.change(path.join(root, "docs/guide.md"));
    const site = await scan();
    assert.equal(site.byUrl.has("/docs/guide"), false);
    assert.ok(site.byUrl.has("/"), "the other pages are still there");
  });

  test("the scans before and after a change don't share changed objects", async () => {
    const { change, scan } = await project();
    const before = await scan();
    const beforeTitles = before.collections.blog.map((post) => post.title);
    await change({ "blog/2025-02-01-b.md": "---\ntitle: B, edited\n---\n" });
    await scan();
    assert.deepEqual(
      before.collections.blog.map((post) => post.title),
      beforeTitles,
      "an earlier site model doesn't change",
    );
  });
});

/** The site with its root left out, to compare projects in different folders. */
function relocate(site, root) {
  return {
    ...site,
    root: "<root>",
    pages: site.pages.map((page) => ({ ...page, file: path.relative(root, page.file) })),
    byUrl: new Map([...site.byUrl].map(([url, page]) => [url, page.inputPath])),
  };
}

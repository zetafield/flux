import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { after, describe, test } from "node:test";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { build } from "vite";

const run = promisify(execFile);
const here = path.dirname(fileURLToPath(import.meta.url));
const bin = path.join(here, "../bin/create-flux.mjs");
const templates = path.join(here, "../templates");

// Sites are created inside this package, so the scaffolded vite.config.js
// resolves @terriblywise/flux and vite from the workspace.
const workDir = path.join(here, ".sites");
after(() => fs.rm(workDir, { recursive: true, force: true }));

async function create(name, args) {
  await fs.mkdir(workDir, { recursive: true });
  await run(process.execPath, [bin, name, "-y", ...args], { cwd: workDir });
  assert.equal(
    await fs.readFile(path.join(workDir, name, "AGENTS.md"), "utf8"),
    await fs.readFile(path.join(here, "../skills/flux/references/site.md"), "utf8"),
  );
  return path.join(workDir, name);
}

const exists = (file) =>
  fs.access(file).then(
    () => true,
    () => false,
  );

describe("create-flux", () => {
  test("help shows the scoped create commands", async () => {
    const { stdout } = await run(process.execPath, [bin, "--help"]);
    assert.ok(stdout.includes("$ npm create @terriblywise/flux my-blog -- --yes --template blog"));
    assert.ok(stdout.includes("$ pnpm create @terriblywise/flux"));
  });

  test("workspace:* only in a pnpm workspace that has Flux in it", async () => {
    const tmp = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), "create-flux-")));
    try {
      const fluxVersion = async (workspace, files = {}) => {
        const root = path.join(tmp, workspace);
        for (const [file, content] of Object.entries(files)) {
          await fs.mkdir(path.dirname(path.join(root, file)), { recursive: true });
          await fs.writeFile(path.join(root, file), content);
        }
        await fs.mkdir(path.join(root, "apps"), { recursive: true });
        await run(process.execPath, [bin, "site", "-y"], { cwd: path.join(root, "apps") });
        const pkg = JSON.parse(
          await fs.readFile(path.join(root, "apps/site/package.json"), "utf8"),
        );
        return pkg.devDependencies["@terriblywise/flux"];
      };

      const without = await fluxVersion("other", {
        "pnpm-workspace.yaml": "packages:\n  - apps/*\n",
        "apps/web/package.json": '{ "name": "web" }',
      });
      assert.ok(without && without !== "workspace:*", "a workspace without Flux");

      const withFlux = await fluxVersion("flux-fork", {
        "pnpm-workspace.yaml":
          "packages:\n  - 'apps/*' # sites\n  - \"libs/**\"\n  - '!**/test/**'\ncatalog:\n  vite: ^8\n",
        "libs/vendor/flux/package.json": '{ "name": "@terriblywise/flux" }',
      });
      assert.equal(withFlux, "workspace:*", "Flux nested in the workspace");
    } finally {
      await fs.rm(tmp, { recursive: true, force: true });
    }
  });

  test("minimal: a site that builds with vite build", async () => {
    const root = await create("minimal-site", ["--template", "minimal"]);

    const pkg = JSON.parse(await fs.readFile(path.join(root, "package.json"), "utf8"));
    assert.equal(pkg.name, "minimal-site", "named after the folder");
    assert.deepEqual(pkg.scripts, { dev: "vite", build: "vite build", preview: "vite preview" });
    assert.ok(pkg.devDependencies.vite);
    assert.ok(pkg.devDependencies["@terriblywise/flux"]);
    assert.equal(pkg.devDependencies.shiki, undefined, "no highlighting, so no Shiki");
    assert.equal(await exists(path.join(root, "flux.config.js")), false);

    await build({ root, logLevel: "silent" });
    assert.equal(await exists(path.join(root, "dist/AGENTS.html")), false);
    const html = await fs.readFile(path.join(root, "dist/index.html"), "utf8");
    assert.match(html, /Welcome to minimal-site/);
  });

  test("blog: posts with formatted dates and highlighted code", async () => {
    const root = await create("blog-site", ["--template", "blog"]);
    const pkg = JSON.parse(await fs.readFile(path.join(root, "package.json"), "utf8"));
    assert.ok(pkg.devDependencies.shiki, "the blog highlights code, so it needs Shiki");
    await build({ root, logLevel: "silent" });

    const blog = await fs.readFile(path.join(root, "dist/blog.html"), "utf8");
    assert.match(blog, /<time datetime="2025-08-20">August 20, 2025<\/time>/);
    const post = await fs.readFile(path.join(root, "dist/blog/demo-page.html"), "utf8");
    assert.match(post, /class="shiki/);
  });

  test("empty: project files and site instructions without pages", async () => {
    const root = await create("empty-site", ["--template", "empty"]);
    assert.deepEqual((await fs.readdir(root)).sort(), [
      ".gitignore",
      "AGENTS.md",
      "package.json",
      "vite.config.js",
    ]);
  });

  test("copies images byte for byte", async () => {
    const root = path.join(workDir, "minimal-site");
    const original = await fs.readFile(path.join(templates, "minimal/public/favicon.png"));
    const copied = await fs.readFile(path.join(root, "public/favicon.png"));
    assert.ok(copied.equals(original));
  });

  test("writes .gitignore, which npm would leave out of the package", async () => {
    const gitignore = await fs.readFile(path.join(workDir, "minimal-site/.gitignore"), "utf8");
    assert.match(gitignore, /^dist$/m);
    assert.equal(await exists(path.join(workDir, "minimal-site/_gitignore")), false);
  });

  test("rejects an unknown template", async () => {
    await assert.rejects(create("nope-site", ["--template", "nope"]), (error) => {
      assert.match(error.stdout, /Unknown template "nope"/);
      return true;
    });
  });
});

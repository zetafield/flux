import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, test } from "node:test";

const script = path.join(import.meta.dirname, "deploy-site.mjs");
const config = path.join(import.meta.dirname, "../.changeset/config.json");
const DEPLOY = "pnpm dlx cf@1.1.0 deploy website/_site";

const FLUX = '---\n"@terriblywise/flux": patch\n---\n\nFix\n';
const CREATE_FLUX = '---\n"@terriblywise/create-flux": minor\n---\n\nFeature\n';

describe("deploy-site", () => {
  let root;

  // A small workspace with this repo's package names and Changesets config.
  beforeEach(() => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), "deploy-site-"));
    const pkg = (name, version) => JSON.stringify({ name, version, private: !version });
    write("package.json", pkg("monorepo"));
    write("pnpm-workspace.yaml", "packages:\n  - packages/*\n  - website\n");
    write("packages/flux/package.json", pkg("@terriblywise/flux", "1.0.0"));
    write("packages/create-flux/package.json", pkg("@terriblywise/create-flux", "1.0.0"));
    write("website/package.json", pkg("website"));
    write(".changeset/config.json", fs.readFileSync(config, "utf8"));
    write(".changeset/README.md", "# Changesets\n");
    // Stands in for pnpm: prints the command instead of deploying.
    write("bin/pnpm", '#!/bin/sh\necho "pnpm $*"\nexit "${PNPM_EXIT:-0}"\n');
    fs.chmodSync(path.join(root, "bin/pnpm"), 0o755);
  });
  afterEach(() => fs.rmSync(root, { recursive: true, force: true }));

  function write(file, content) {
    fs.mkdirSync(path.dirname(path.join(root, file)), { recursive: true });
    fs.writeFileSync(path.join(root, file), content);
  }

  function run(args = [], env = {}) {
    const PATH = `${path.join(root, "bin")}${path.delimiter}${process.env.PATH}`;
    const options = { cwd: root, env: { ...process.env, ...env, PATH }, encoding: "utf8" };
    const { status, stdout } = spawnSync(process.execPath, [script, ...args], options);
    return { status, stdout: stdout.trim() };
  }

  test("deploys when there are no changesets", () => {
    assert.deepEqual(run(), { status: 0, stdout: DEPLOY });
  });

  test("waits for pending releases, and the build passes", () => {
    write(".changeset/fix.md", FLUX);
    write(".changeset/feature.md", CREATE_FLUX);
    const { status, stdout } = run();
    assert.equal(status, 0);
    assert.match(stdout, /^Not deploying the site: waiting for the release of /);
    assert.match(stdout, /@terriblywise\/flux@1\.0\.1/);
    assert.match(stdout, /@terriblywise\/create-flux@1\.1\.0/);
  });

  test("--force deploys with a release pending", () => {
    write(".changeset/fix.md", FLUX);
    assert.deepEqual(run(["--force"]), { status: 0, stdout: DEPLOY });
  });

  // No release PR would remove these, so waiting for one would never end.
  for (const [name, file, content] of [
    ["an empty changeset", "empty.md", "---\n---\n\nNothing to release\n"],
    ["a changeset for the website only", "site.md", '---\n"website": patch\n---\n\nDocs\n'],
    ["a hidden file", ".hidden.md", FLUX],
  ]) {
    test(`${name} doesn't hold the deploy`, () => {
      write(`.changeset/${file}`, content);
      assert.deepEqual(run(), { status: 0, stdout: DEPLOY });
    });
  }

  test("fails without deploying for an invalid changeset or option", () => {
    const typo = run(["--froce"]);
    assert.notEqual(typo.status, 0);
    assert.equal(typo.stdout, "");
    write(".changeset/invalid.md", "no frontmatter\n");
    const invalid = run();
    assert.notEqual(invalid.status, 0);
    assert.doesNotMatch(invalid.stdout, /cf@/);
  });

  test("fails when the deploy fails", () => {
    assert.notEqual(run([], { PNPM_EXIT: "3" }).status, 0);
  });
});

#!/usr/bin/env node
// Deploys the built docs site, unless a release is pending: the site describes
// the Flux that's on npm, so docs for unreleased changes wait for the release.
//
// Cloudflare Workers Builds runs this on every push to main. A pending
// changeset holds the deploy. Merging the release PR removes the changesets
// and is a push to main itself, so it deploys everything that waited.
//
//   pnpm site:deploy [--force]
//
// --force deploys anyway, with any docs for unreleased changes.

import { execFileSync } from "node:child_process";
import { readdirSync } from "node:fs";
import path from "node:path";
import { parseArgs } from "node:util";

const root = path.join(import.meta.dirname, "..");
const { values } = parseArgs({ options: { force: { type: "boolean", default: false } } });

const pending = readdirSync(path.join(root, ".changeset")).filter(
  (file) => file.endsWith(".md") && file !== "README.md",
);

if (pending.length > 0 && !values.force) {
  // Waiting isn't a failure, so the build still passes.
  console.log(`Not deploying the site: waiting for the release of ${pending.join(", ")}.`);
} else {
  execFileSync("pnpm", ["dlx", "cf@1.1.0", "deploy", "website/_site"], {
    cwd: root,
    stdio: "inherit",
  });
}

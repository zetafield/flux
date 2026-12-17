#!/usr/bin/env node
// Deploys the built docs site, unless a release is pending: the site describes
// the Flux that's on npm, so docs for unreleased changes wait for the release.
//
// Cloudflare Workers Builds runs this on every push to main. Changesets that
// will release a package hold the deploy. Merging the release PR removes them
// and is a push to main itself, so it deploys everything that waited.
//
//   pnpm site:deploy [--force]
//
// --force deploys anyway, with any docs for unreleased changes.

import { execFileSync } from "node:child_process";
import { parseArgs } from "node:util";
import getReleasePlan from "@changesets/get-release-plan";

const { values } = parseArgs({ options: { force: { type: "boolean", default: false } } });
const pending = values.force ? [] : await pendingReleases();

if (pending.length > 0) {
  // Waiting isn't a failure, so the build still passes.
  console.log(`Not deploying the site: waiting for the release of ${pending.join(" and ")}.`);
} else {
  execFileSync("pnpm", ["dlx", "cf@1.1.0", "deploy", "website/_site"], { stdio: "inherit" });
}

/**
 * The releases Changesets would make now. Not every changeset makes one: an
 * empty one, or one for the website only, never gets a release PR.
 */
async function pendingReleases() {
  const { releases } = await getReleasePlan(process.cwd());
  return releases
    .filter(({ type }) => type !== "none")
    .map(({ name, newVersion }) => `${name}@${newVersion}`);
}

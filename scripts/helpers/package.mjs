// Packing and installing, as npm users get Flux.

import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

export const run = promisify(execFile);
export const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");

export function npm([command, ...args], cwd) {
  const quiet = ["--no-audit", "--no-fund", "--loglevel=error"];
  return run("npm", [command, ...quiet, ...args], { cwd, maxBuffer: 64 * 1024 * 1024 });
}

// A folder outside the repo, so nothing in it finds Flux's workspace.
// KEEP=1 keeps it, to look at the sites.
export async function workFolder(prefix) {
  const work = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), prefix)));
  const remove = async () => {
    if (process.env.KEEP) console.log(`Kept ${work}`);
    else await fs.rm(work, { recursive: true, force: true, maxRetries: 5 });
  };
  return { work, remove };
}

// Packs a package as npm publishes it, and checks what goes in the tarball.
export async function pack(dir, work, expected = []) {
  const { stdout } = await npm(
    ["pack", "--json", "--pack-destination", work],
    path.join(repo, dir),
  );
  const [info] = JSON.parse(stdout);
  const files = info.files.map((file) => file.path);
  for (const file of [...expected, "LICENSE", "package.json"]) {
    assert.ok(files.includes(file), `${info.name} tarball has ${file}`);
  }
  const stray = files.filter((file) => /^(test|node_modules)\//.test(file));
  assert.deepEqual(stray, [], `${info.name} tarball leaves out tests`);
  console.log(`packed ${info.name}@${info.version}: ${files.length} files`);
  return { ...info, tarball: path.join(work, info.filename) };
}

export async function installedVersion(site, pkg) {
  return (await readJson(path.join(site, "node_modules", pkg, "package.json"))).version;
}

export async function readJson(file) {
  return JSON.parse(await fs.readFile(file, "utf8"));
}

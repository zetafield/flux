import fg from "fast-glob";
import matter from "gray-matter";
import { existsSync, readFileSync, statSync } from "node:fs";
import fs from "node:fs/promises";
import path from "node:path";
import { setImmediate } from "node:timers/promises";
import { FluxError } from "./errors.mjs";

const DATE_PREFIX = /^(\d{4}-\d{2}-\d{2})-/;

const toPosix = (file) => file.split(path.sep).join("/");
const RESERVED_COLLECTIONS = new Set(["all", "root"]);
// Frontmatter fields Flux sets. A page's own value would be lost.
const RESERVED_FIELDS = [
  ["url", "Flux sets a page's URL from its file path"],
  ["inputPath", "Flux sets it to the page's file"],
  ["content", "it is the page's rendered content"],
];

/** @typedef {ReturnType<typeof readPage>} Page */
/** @typedef {ReturnType<typeof buildSite>} Site */

/**
 * @typedef {object} ScanOptions
 * @property {string} root
 * @property {string} [publicDir]
 * @property {string} [outDir]
 * @property {string} [base] Where the site lives, like "/docs/". Page URLs in
 *   templates include it; routing uses URLs without it.
 * @property {boolean} [drafts]
 * @property {string[]} [ignore]
 */

/**
 * Scan the project once and build the site model: every page, its URL, the
 * collections and the global data. Rendering reads from this model and never
 * touches the file system for other pages.
 *
 * @param {ScanOptions} options
 */
export async function scanSite(options) {
  const paths = await discoverPages(options);
  const { pages, byUrl } = await readPages(options, paths);
  const data = await loadData(options.root);
  return buildSite(options, pages, data, byUrl);
}

/**
 * The pages' files, relative to root with forward slashes, sorted. Leaves
 * out everything that isn't a page: folders starting with _ (layouts,
 * includes, data), node_modules, root project docs, the public and output folders,
 * the site's own ignore patterns, and drafts unless they're wanted.
 *
 * @param {ScanOptions} options
 * @returns {Promise<string[]>}
 */
export async function discoverPages({ root, publicDir, outDir, drafts = false, ignore = [] }) {
  const files = await fg(["**/*.{md,html}"], {
    cwd: root,
    ignore: [
      "**/node_modules/**",
      "**/_*/**", // _layouts, _includes, _data, ...
      "README.md",
      "AGENTS.md",
      "CLAUDE.md",
      ...folderGlob(root, publicDir),
      ...folderGlob(root, outDir),
      ...ignore,
    ],
  });
  files.sort();
  return drafts ? files : files.filter((file) => !path.posix.basename(file).startsWith("_"));
}

/**
 * Read and parse each page, in order, and index it by URL. Each page is
 * checked for clashes as soon as it's read, so errors come in file order
 * and a scan stops at the first one.
 *
 * @param {ScanOptions} options
 * @param {string[]} paths From discoverPages.
 * @param {object} [reuse]
 * @param {Map<string, Page>} [reuse.unchanged] Pages by input path whose
 *   files haven't changed since they were read: used as they are.
 * @param {boolean} [reuse.checkPublic] Check unchanged pages against the
 *   public folder again, after it changed.
 */
export async function readPages(options, paths, { unchanged, checkPublic = true } = {}) {
  const { root, base = "/" } = options;
  const pages = [];
  const byUrl = new Map();
  for (const inputPath of paths) {
    // Pages are read synchronously, which is much faster. Every 100 pages,
    // the dev server gets to answer requests in between.
    if (pages.length > 0 && pages.length % 100 === 0) await setImmediate();
    const known = unchanged?.get(inputPath);
    const page = known ?? readPage(root, inputPath, base);
    indexPage(options, byUrl, page, !known || checkPublic);
    pages.push(page);
  }
  return { pages, byUrl };
}

/**
 * A scanner for a site that changes, in the dev server: told which files
 * changed, each scan reads only those again. Every scan gives the same site
 * as scanSite would at that moment, or fails with the same error, as long
 * as every change in the project is reported. Vite's dev watcher reports
 * them all; build watch mode doesn't, so builds use scanSite.
 *
 * - A changed page is read again; the other pages are reused as they are.
 * - A changed file that isn't a known page, or no longer exists, runs
 *   discovery again: new, removed and renamed pages, drafts and ignored
 *   files are found as in a fresh scan. Whether the watcher called it an
 *   addition, a change or a removal doesn't matter.
 * - _data is loaded again only when a file in it changed.
 * - A change in the public folder checks every page against it again.
 * - Templates don't change the site model: with only those changed, a scan
 *   gives the same site object as before.
 *
 * Scans run one at a time. A scan works from the changes reported before it
 * started; later ones wait for the next scan. A scan that fails keeps
 * nothing, so the next one does its work again.
 *
 * @param {ScanOptions} options
 */
export function createScanner(options) {
  const { root, publicDir } = options;
  /** The last site scanned, and its pages by input path. */
  let site = null;
  let pages = new Map();
  let paths = null;
  let pending = noChanges();
  let queue = Promise.resolve();

  function noChanges() {
    return { files: new Set(), data: false, public: false };
  }

  return {
    /**
     * Report a file that was added, changed or removed.
     *
     * @param {string} file Absolute path.
     */
    change(file) {
      if (publicDir && isInside(publicDir, file)) {
        pending.public = true;
        return;
      }
      if (!isInside(root, file)) return;
      const rel = toPosix(path.relative(root, file));
      const slash = rel.indexOf("/");
      const top = slash === -1 ? null : rel.slice(0, slash);
      if (top === "_data") pending.data = true;
      // _layouts, _includes and other _ folders hold no pages.
      else if (top?.startsWith("_")) return;
      else pending.files.add(rel);
    },

    /** The site as it is now. @returns {Promise<Site>} */
    scan() {
      const result = queue.then(next);
      queue = result.catch(() => {});
      return result;
    },
  };

  async function next() {
    const changes = pending;
    pending = noChanges();
    try {
      // A changed file that isn't a page, or is no longer a file, may change
      // which files are pages: a new page, a removed one (or one replaced by
      // a folder), or a draft or ignored file.
      const discover =
        !site ||
        [...changes.files].some((file) => !pages.has(file) || !isFile(path.join(root, file)));
      const nextPaths = discover ? await discoverPages(options) : paths;
      const samePaths = nextPaths === paths || sameList(nextPaths, paths);
      const pagesChanged = !samePaths || [...changes.files].some((file) => pages.has(file));
      if (site && !pagesChanged && !changes.data && !changes.public) return site;

      const unchanged = new Map(pages);
      for (const file of changes.files) unchanged.delete(file);
      const read = await readPages(options, nextPaths, {
        unchanged,
        checkPublic: !site || changes.public,
      });
      const data = !site || changes.data ? await loadData(root) : site.data;

      site = buildSite(options, read.pages, data, read.byUrl);
      paths = nextPaths;
      pages = new Map(read.pages.map((page) => [page.inputPath, page]));
      return site;
    } catch (error) {
      for (const file of changes.files) pending.files.add(file);
      pending.data ||= changes.data;
      pending.public ||= changes.public;
      throw error;
    }
  }
}

function isFile(file) {
  return statSync(file, { throwIfNoEntry: false })?.isFile() ?? false;
}

function isInside(dir, file) {
  const rel = path.relative(dir, file);
  return rel !== "" && !rel.startsWith("..") && !path.isAbsolute(rel);
}

function sameList(a, b) {
  return a?.length === b?.length && a.every((item, i) => item === b[i]);
}

/**
 * The site model from pages that are already read: the URL index and the
 * collections. Doesn't read the pages' files again.
 *
 * @param {ScanOptions} options
 * @param {ReturnType<typeof readPage>[]} pages In file order.
 * @param {object} data From loadData.
 * @param {Map<string, ReturnType<typeof readPage>>} [byUrl] The pages by URL,
 *   from readPages. Without it, the pages are indexed and checked here.
 */
export function buildSite(options, pages, data, byUrl = indexPages(options, pages)) {
  return {
    root: options.root,
    pages,
    byUrl,
    data,
    collections: buildCollections(pages),
  };
}

function indexPages(options, pages) {
  const byUrl = new Map();
  for (const page of pages) indexPage(options, byUrl, page);
  return byUrl;
}

/** Add a page to the URL index. Throws if it clashes with another page or a public file. */
function indexPage({ root, publicDir }, byUrl, page, checkPublic = true) {
  const existing = byUrl.get(page.url);
  if (existing) {
    throw new FluxError(
      `Two files map to the same URL ${page.url}: ${existing.inputPath} and ${page.inputPath}`,
    );
  }
  if (checkPublic) checkPublicFile(root, publicDir, page);
  byUrl.set(page.url, page);
}

/** Vite copies public/ into the output as is, so one file would replace the other. */
function checkPublicFile(root, publicDir, page) {
  if (!publicDir || !existsSync(path.join(publicDir, page.outputPath))) return;
  const publicFile = path.relative(root, path.join(publicDir, page.outputPath));
  throw new FluxError(
    `${page.inputPath} and ${toPosix(publicFile)} would both be ${page.outputPath}. Rename or remove one.`,
  );
}

/** One page: its URL, output path, frontmatter and body. */
export function readPage(root, inputPath, base) {
  const file = path.join(root, inputPath);
  // Windows line endings (CRLF) become \n, so Markdown, Liquid and line
  // numbers see the same text on every system. readFileSync is about ten
  // times faster than fs.promises.readFile for many small files.
  const raw = readFileSync(file, "utf8").replace(/\r\n?/g, "\n");

  let parsed;
  try {
    // With options, gray-matter doesn't cache. Its cache keeps every version
    // of every file, and after a failed parse it returns the file as if it
    // had no frontmatter. Flux keeps parsed pages itself (createScanner).
    parsed = matter(raw, {});
  } catch (error) {
    throw new FluxError(`Invalid frontmatter: ${error.message}`, { file: inputPath, cause: error });
  }

  for (const [field, why] of RESERVED_FIELDS) {
    if (field in parsed.data) {
      throw new FluxError(
        `The frontmatter field "${field}" is reserved: ${why}. Rename the field.`,
        { file: inputPath },
      );
    }
  }

  const ext = path.posix.extname(inputPath);
  const dir = path.posix.dirname(inputPath);
  let name = path.posix.basename(inputPath, ext);

  // 2025-08-20-hello.md -> hello, in any folder
  const datePrefix = name.match(DATE_PREFIX);
  if (datePrefix) name = name.slice(datePrefix[0].length);

  const stem = dir === "." ? name : `${dir}/${name}`;
  const url =
    stem === "index" ? "/" : stem.endsWith("/index") ? `/${stem.slice(0, -5)}` : `/${stem}`;

  // An explicit frontmatter date wins over the date in the filename.
  const date = toDate(parsed.data.date ?? datePrefix?.[1], inputPath);

  return {
    file,
    inputPath,
    outputPath: `${stem}.html`,
    url,
    type: ext === ".md" ? "markdown" : "html",
    body: parsed.content,
    // Lines before the body (the frontmatter), so errors can give file line numbers.
    bodyOffset: raw.slice(0, raw.length - parsed.content.length).split("\n").length - 1,
    data: { ...parsed.data, url: base.slice(0, -1) + url, date, inputPath },
  };
}

function toDate(value, inputPath) {
  if (value === undefined || value === null || value === "") return undefined;
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) {
    throw new FluxError(`Invalid date "${value}"`, { file: inputPath });
  }
  return date;
}

function buildCollections(pages) {
  const collections = { all: [], root: [] };

  for (const page of pages) {
    collections.all.push(page.data);

    const slash = page.inputPath.indexOf("/");
    if (slash === -1) {
      collections.root.push(page.data);
      continue;
    }

    const name = page.inputPath.slice(0, slash);
    if (RESERVED_COLLECTIONS.has(name)) {
      throw new FluxError(
        `The folder name "${name}" is reserved for the built-in collections.all and collections.root. Rename the folder.`,
        { file: page.inputPath },
      );
    }
    const list = (collections[name] ??= []);
    // blog/index.md is the page that lists the blog, not a post in it.
    if (page.inputPath !== `${name}/index.md` && page.inputPath !== `${name}/index.html`) {
      list.push(page.data);
    }
  }

  for (const list of Object.values(collections)) list.sort(newestFirst);
  return collections;
}

function newestFirst(a, b) {
  if (a.date && b.date) return b.date - a.date || a.inputPath.localeCompare(b.inputPath);
  if (a.date) return -1;
  if (b.date) return 1;
  return a.inputPath.localeCompare(b.inputPath);
}

/** _data/site.json -> data.site, _data/blog/authors.json -> data.blog.authors */
export async function loadData(root) {
  const dataDir = path.join(root, "_data");
  const files = await fg(["**/*.json"], { cwd: dataDir }).catch(() => []);
  const data = {};

  for (const file of files.sort()) {
    let value;
    try {
      value = JSON.parse(await fs.readFile(path.join(dataDir, file), "utf8"));
    } catch (error) {
      throw new FluxError(`Invalid JSON: ${error.message}`, {
        file: `_data/${file}`,
        cause: error,
      });
    }

    const keys = file.replace(/\.json$/i, "").split("/");
    let target = data;
    for (const key of keys.slice(0, -1)) target = target[key] ??= {};
    target[keys.at(-1)] = value;
  }

  return data;
}

/** Glob that ignores a folder, if that folder is inside the project. */
function folderGlob(root, dir) {
  if (!dir) return [];
  const rel = path.relative(root, dir);
  if (!rel || rel.startsWith("..") || path.isAbsolute(rel)) return [];
  return [`${rel.split(path.sep).join("/")}/**`];
}

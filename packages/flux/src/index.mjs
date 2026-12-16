import { existsSync } from "node:fs";
import path from "node:path";
import { FluxError } from "./errors.mjs";
import { createRenderer, TEMPLATE_DIRS } from "./render.mjs";
import { createScanner, scanSite } from "./site.mjs";

export { FluxError };

/**
 * Flux: a content layer for Vite.
 *
 * Turns Markdown and HTML content into pages. Vite does everything else, in
 * dev and build alike: the rendered pages are ordinary HTML entries to Vite.
 *
 * @param {import("./index").FluxOptions} [options]
 * @returns {import("vite").Plugin}
 */
export function flux(options = {}) {
  let config;
  let root;
  /** @type {Promise<{ site: any, render: Function, content: Function, byFile: Map<string, any> }> | null} */
  let state = null;
  /** Dev: keeps the pages it has read, and reads again only what changed. */
  let scanner = null;
  /** The HTML entries the build started with. */
  let inputs = new Set();

  function load() {
    if (state) return state;
    const scanOptions = {
      root,
      publicDir: config.publicDir,
      outDir: path.resolve(root, config.build.outDir),
      base: pathBase(config.base),
      drafts: options.drafts,
      ignore: options.ignore,
    };
    const current = (async () => {
      // The dev server reports every change in the project, so it can scan
      // incrementally. Build watch mode only sees the files it watches (not
      // a new _data folder or the public folder), so each rebuild scans the
      // whole site.
      const site =
        config.command === "build"
          ? await scanSite(scanOptions)
          : await (scanner ??= createScanner(scanOptions)).scan();
      // A new renderer each time: templates may have changed, and content
      // rendered before may show other pages (collections) that did.
      const { render, content } = await createRenderer(site, {
        markdown: options.markdown,
        warn: (message) => config.logger.warn(message),
      });
      const byFile = new Map(site.pages.map((page) => [htmlId(page), page]));
      return { site, render, content, byFile, view: null };
    })();
    // A failed scan is not cached: the next request or build tries again.
    current.catch(() => {
      if (state === current) state = null;
    });
    state = current;
    return current;
  }

  function htmlId(page) {
    return path.join(root, page.outputPath);
  }

  /**
   * A file changed. Content, templates and data change pages: the next load
   * scans and renders again. The public folder can clash with pages, so the
   * next scan checks it, but its own changes are Vite's to reload.
   *
   * @param {string} file Added, changed or removed.
   * @returns {boolean} Whether pages changed.
   */
  function changed(file) {
    if (config.publicDir && isInside(config.publicDir, file)) {
      scanner?.change(file);
      state = null;
      return false;
    }
    if (!isContent(file)) return false;
    scanner?.change(file);
    state = null;
    return true;
  }

  /** Content, templates and data: anything that can change a page. */
  function isContent(file) {
    if (!isInside(root, file)) return false;
    const top = path.relative(root, file).split(path.sep)[0];
    return /\.(md|html|liquid)$/.test(file) || top === "_data" || TEMPLATE_DIRS.includes(top);
  }

  return {
    name: "flux",
    enforce: "pre",

    // For other plugins and vite.config.js: the site as Flux sees it.
    api: {
      /** @returns {Promise<import("./index").FluxSite>} */
      async getSite() {
        if (!config) {
          throw new FluxError(
            "getSite() needs Vite's resolved config. Call it in a plugin hook, such as generateBundle.",
          );
        }
        const current = await load();
        current.view ??= siteView(current.site, current.content);
        return current.view;
      },
    },

    config(userConfig) {
      // Pages are separate HTML files, not a single-page app.
      const extra = { appType: "mpa" };
      if (userConfig.build?.watch) {
        // Flux watches page folders, so new pages are built. Vite doesn't
        // leave out the output folder, so writing it would start a new build.
        const outDir = path.resolve(userConfig.root ?? ".", userConfig.build.outDir ?? "dist");
        extra.build = {
          watch: { exclude: [`${toPosix(outDir)}/**`, "**/node_modules/**", "**/.git/**"] },
        };
      }
      return extra;
    },

    configResolved(resolved) {
      config = resolved;
      root = resolved.root;
      rejectOldConfig(root);
    },

    // Build: every page becomes an HTML entry. The HTML exists only in
    // memory; Vite processes it as if it were a file at the page's output path.
    async options(options) {
      if (config.command !== "build") return null;
      if (options.input && !isDefaultInput(options.input, root)) {
        throw new FluxError(
          "Flux makes the build's entries from your content. Remove input (or build.rolldownOptions.input) from the Vite config.",
        );
      }
      const { site, byFile } = await load();
      if (site.pages.length === 0) {
        throw new FluxError(`No pages found in ${root}. Add an index.md or index.html.`);
      }
      inputs = new Set(byFile.keys());
      return { ...options, input: [...inputs] };
    },

    // Build watch mode (vite build --watch): watch the content, which Vite
    // doesn't see as modules, and rescan when it changes.
    async buildStart() {
      if (config.command !== "build" || !this.meta.watchMode) return;
      const { site } = await load();
      for (const page of site.pages) this.addWatchFile(page.file);
      for (const dir of ["_data", ...TEMPLATE_DIRS]) {
        const folder = path.join(root, dir);
        if (existsSync(folder)) this.addWatchFile(folder);
      }
      // Page folders, for new pages.
      for (const dir of new Set(site.pages.map((page) => path.dirname(page.file)))) {
        this.addWatchFile(dir);
      }
      // Vite keeps the entries it started with. Add pages that are new since.
      for (const page of site.pages) {
        const id = htmlId(page);
        if (!inputs.has(id)) this.emitFile({ type: "chunk", id });
      }
    },

    watchChange(id) {
      changed(id);
    },

    async resolveId(id, importer, resolveOptions) {
      if (config.command === "build") {
        if (!id.endsWith(".html")) return null;
        const { byFile } = await load();
        // A removed page that is still an entry reaches load, which explains.
        return byFile.has(id) || inputs.has(id) ? id : null;
      }
      // Dev: an inline <script type="module"> becomes a module named after its
      // page's HTML file. That file exists only in memory, so Vite treats the
      // module as virtual (\0...), with no folder for "./demo.js". Resolve
      // its imports from the page's folder, as the build does.
      if (importer?.startsWith("\0") && importer.includes("?html-proxy")) {
        const file = path.join(root, cleanUrl(importer.slice(1)));
        const byFile = await load().then(
          (current) => current.byFile,
          () => null,
        );
        if (!byFile?.has(file)) return null;
        return this.resolve(id, file, { ...resolveOptions, skipSelf: true });
      }
      return null;
    },

    async load(id) {
      if (config.command !== "build" || !id.endsWith(".html")) return null;
      const { byFile, render } = await load();
      const page = byFile.get(id);
      if (!page) {
        if (!inputs.has(id)) return null;
        // Vite keeps building the entries it started with.
        throw new FluxError(
          `The page for ${path.relative(root, id)} was removed. Restart vite build --watch to stop building it.`,
        );
      }
      try {
        return await render(page);
      } catch (error) {
        throw withSourceFile(error, root);
      }
    },

    // Dev: render pages on request, then hand them to Vite like any HTML file.
    configureServer(server) {
      const reload = (file) => {
        if (changed(file)) server.ws.send({ type: "full-reload", path: "*" });
      };
      server.watcher.on("add", reload);
      server.watcher.on("unlink", reload);

      // The URL as requested. Vite's HTML fallback rewrites req.url later
      // (/about to /about.html when that file exists) and drops the query.
      server.middlewares.use((req, _res, next) => {
        req[REQUESTED_URL] = req.url;
        next();
      });

      // After Vite's own middlewares: base, module requests (?raw, ?import,
      // inline scripts), public and static files are Vite's, as in any app.
      return () => {
        server.middlewares.use(async (req, res, next) => {
          if (req.method !== "GET" && req.method !== "HEAD") return next();
          const base = server.config.base;
          const requested = stripBase(req[REQUESTED_URL] ?? req.url, base);
          const pathname = requested && pathnameOf(requested);
          if (!pathname || isViteInternal(pathname) || isModuleRequest(requested)) return next();

          try {
            let current;
            try {
              current = await load();
            } catch (error) {
              // A broken site is reported on pages only. Assets and Vite's
              // client keep loading, so the error overlay can show.
              if (looksLikePage(pathname)) throw error;
              return next();
            }
            const { site, render } = current;
            const page = findPage(site, pathname);

            if (!page) {
              // An HTML file that is not a page (a draft, a template, an ignored
              // file) is not in the build. Without this, Vite would serve its source.
              if (cleanUrl(req.url).endsWith(".html")) {
                res.statusCode = 404;
                return res.end();
              }
              return next();
            }

            // /blog → /blog/, /about/ → /about, /about.html → /about: the page's own
            // URL, as hosts do, so relative links resolve the same as in production.
            // 302, not 301: browsers cache 301s per host, across projects on localhost.
            if (pathname !== page.url) {
              const query = requested.includes("?") ? requested.slice(requested.indexOf("?")) : "";
              res.writeHead(302, { Location: base.slice(0, -1) + encodeURI(page.url) + query });
              return res.end();
            }

            // The page's HTML file, as in the build, so Vite and other plugins
            // see the same file name in dev and build.
            const html = await server.transformIndexHtml(
              `/${page.outputPath}`,
              await render(page),
              req.originalUrl,
            );
            res.setHeader("Content-Type", "text/html; charset=utf-8");
            res.end(html);
          } catch (error) {
            // Vite answers with its error overlay, which reloads once the file is fixed.
            next(withSourceFile(error, root));
          }
        });
      };
    },

    handleHotUpdate({ file, server }) {
      if (!changed(file)) return;
      server.ws.send({ type: "full-reload", path: "*" });
      return [];
    },
  };
}

/**
 * A read-only copy of the site for other plugins. Pages look as they do in
 * templates (page, post): frontmatter, url, date and inputPath. content()
 * renders the page's content without its layout, once, when first called.
 */
function siteView(site, content) {
  const views = new Map();
  for (const page of site.pages) {
    const view = structuredClone(page.data);
    Object.defineProperty(view, "content", { value: () => content(page) });
    views.set(page.data, readOnly(view));
  }
  const collections = {};
  for (const [name, list] of Object.entries(site.collections)) {
    collections[name] = Object.freeze(list.map((data) => views.get(data)));
  }
  return Object.freeze({
    pages: Object.freeze([...views.values()]),
    collections: Object.freeze(collections),
    data: readOnly(structuredClone(site.data)),
  });
}

/**
 * Freeze a copy, all the way down. Freezing a Date doesn't stop setFullYear,
 * so each read of a date gives a new copy: one plugin can't change the
 * dates another one sees. YAML aliases can make loops, so each object is
 * visited once.
 */
function readOnly(value, seen = new WeakSet()) {
  if (!value || typeof value !== "object" || seen.has(value)) return value;
  seen.add(value);
  for (const key of Object.keys(value)) {
    const item = value[key];
    if (item instanceof Date) {
      const time = item.getTime();
      Object.defineProperty(value, key, { get: () => new Date(time), enumerable: true });
    } else {
      readOnly(item, seen);
    }
  }
  return Object.freeze(value);
}

/** flux.config.js was the CLI's config file. Its options would now be ignored. */
function rejectOldConfig(root) {
  for (const name of ["flux.config.js", "flux.config.mjs"]) {
    if (existsSync(path.join(root, name))) {
      throw new FluxError(
        `${name} is no longer used. Move its options into vite.config.js: ` +
          `flux({ markdown: { ... } }) for Flux, and the rest of the "vite" key at the top level. ` +
          `Then delete ${name}.`,
      );
    }
  }
}

const REQUESTED_URL = Symbol("flux requested url");

/**
 * The path the site lives at, from Vite's base: "/docs/" stays "/docs/", a
 * full URL gives its path, and a relative base ("./") gives "/", since page
 * links can't be relative to every page at once.
 */
function pathBase(base) {
  if (base.startsWith("/")) return base;
  if (/^[a-z][a-z\d+.-]*:\/\//i.test(base)) return new URL(base).pathname;
  return "/";
}

/** The URL without Vite's base (/docs/about → /about), or null if outside it. */
function stripBase(url, base) {
  if (base === "/") return url;
  if (!url.startsWith(base)) return null;
  return url.slice(base.length - 1);
}

function isInside(dir, file) {
  const rel = path.relative(dir, file);
  return rel !== "" && !rel.startsWith("..") && !path.isAbsolute(rel);
}

function toPosix(file) {
  return file.split(path.sep).join("/");
}

function cleanUrl(url) {
  return url.replace(/[?#].*$/, "");
}

/** Requests for modules, not pages: import x from "./about.html?raw" */
function isModuleRequest(url) {
  return /[?&](import|raw|url|inline|worker|sharedworker|html-proxy|direct)(?:[=&]|$)/.test(url);
}

function pathnameOf(requestUrl) {
  try {
    return decodeURIComponent(new URL(requestUrl, "http://flux").pathname);
  } catch {
    return null;
  }
}

/** Vite's own modules: /@vite/client, /@fs/..., /__open-in-editor */
function isViteInternal(pathname) {
  return pathname.startsWith("/@") || pathname.startsWith("/__");
}

/** /about, /blog/ or /about.html, but not /assets/main.css */
function looksLikePage(pathname) {
  const last = pathname.slice(pathname.lastIndexOf("/") + 1);
  return !last.includes(".") || last.endsWith(".html");
}

/**
 * Point the error at the content file, and at the line for Liquid errors, so
 * the overlay and build log name it.
 */
function withSourceFile(error, root) {
  if (!(error instanceof FluxError) || !error.file) return error;
  error.id = path.join(root, error.file);
  const position = error.cause?.token?.getPosition?.();
  if (position) error.loc = { file: error.id, line: position[0], column: position[1] };
  return error;
}

/** /about, /about/ and /about.html all find the page at /about. */
function findPage(site, pathname) {
  const candidates = [pathname];
  if (pathname.endsWith("/index.html")) candidates.push(pathname.slice(0, -10));
  else if (pathname.endsWith(".html")) candidates.push(pathname.slice(0, -5));
  else if (pathname.endsWith("/")) candidates.push(pathname.slice(0, -1));
  else candidates.push(`${pathname}/`);

  for (const url of candidates) {
    const page = site.byUrl.get(url);
    if (page) return page;
  }
  return null;
}

/** Vite fills in <root>/index.html when no input is configured. */
function isDefaultInput(input, root) {
  return typeof input === "string" && path.resolve(input) === path.join(root, "index.html");
}

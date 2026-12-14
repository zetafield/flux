import { existsSync } from "node:fs";
import path from "node:path";
import { FluxError } from "./errors.mjs";
import { createRenderer, TEMPLATE_DIRS } from "./render.mjs";
import { scanSite } from "./site.mjs";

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
  /** @type {Promise<{ site: any, render: Function }> | null} */
  let state = null;

  function load() {
    if (state) return state;
    const current = (async () => {
      const site = await scanSite({
        root,
        publicDir: config.publicDir,
        outDir: path.resolve(root, config.build.outDir),
        drafts: options.drafts,
        ignore: options.ignore,
      });
      const render = await createRenderer(site, {
        markdown: options.markdown,
        warn: (message) => config.logger.warn(message),
      });
      const byFile = new Map(site.pages.map((page) => [htmlId(page), page]));
      return { site, render, byFile };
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

  function invalidate() {
    state = null;
  }

  /** Content, templates and data: anything that can change a page. */
  function isContent(file) {
    const rel = path.relative(root, file);
    if (rel.startsWith("..") || path.isAbsolute(rel)) return false;
    if (config.publicDir && !path.relative(config.publicDir, file).startsWith("..")) return false;
    const top = rel.split(path.sep)[0];
    return /\.(md|html|liquid)$/.test(rel) || top === "_data" || TEMPLATE_DIRS.includes(top);
  }

  return {
    name: "flux",
    enforce: "pre",

    config() {
      // Pages are separate HTML files, not a single-page app.
      return { appType: "mpa" };
    },

    configResolved(resolved) {
      config = resolved;
      root = resolved.root;
      rejectOldConfig(root);
    },

    // Build: every page becomes an HTML entry. The HTML exists only in
    // memory; Vite processes it as if it were a file at the page's output path.
    async options(rollupOptions) {
      if (config.command !== "build") return null;
      if (rollupOptions.input && !isDefaultInput(rollupOptions.input, root)) {
        throw new FluxError(
          "Flux sets build.rollupOptions.input from your content. Remove it from the Vite config.",
        );
      }
      const { site, byFile } = await load();
      if (site.pages.length === 0) {
        throw new FluxError(`No pages found in ${root}. Add an index.md or index.html.`);
      }
      return { ...rollupOptions, input: [...byFile.keys()] };
    },

    async resolveId(id) {
      if (config.command !== "build" || !id.endsWith(".html")) return null;
      const { byFile } = await load();
      return byFile.has(id) ? id : null;
    },

    async load(id) {
      if (config.command !== "build" || !id.endsWith(".html")) return null;
      const { byFile, render } = await load();
      const page = byFile.get(id);
      if (!page) return null;
      try {
        return await render(page);
      } catch (error) {
        throw withSourceFile(error, root);
      }
    },

    // Dev: render pages on request, then hand them to Vite like any HTML file.
    configureServer(server) {
      const reload = (file) => {
        if (!isContent(file)) return;
        invalidate();
        server.ws.send({ type: "full-reload", path: "*" });
      };
      server.watcher.on("add", reload);
      server.watcher.on("unlink", reload);

      server.middlewares.use(async (req, res, next) => {
        if (req.method !== "GET" && req.method !== "HEAD") return next();
        const pathname = pathnameOf(req.url);
        if (!pathname || isViteInternal(pathname)) return next();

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
          if (!page) return next();

          // /blog → /blog/, /about/ → /about, /about.html → /about: the page's own
          // URL, as hosts do, so relative links resolve the same as in production.
          // 302, not 301: browsers cache 301s per host, across projects on localhost.
          if (pathname !== page.url) {
            const query = req.url.includes("?") ? req.url.slice(req.url.indexOf("?")) : "";
            res.writeHead(302, { Location: encodeURI(page.url) + query });
            return res.end();
          }

          const html = await server.transformIndexHtml(
            req.url,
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
    },

    handleHotUpdate({ file, server }) {
      if (!isContent(file)) return;
      invalidate();
      server.ws.send({ type: "full-reload", path: "*" });
      return [];
    },
  };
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

import { Liquid } from "liquidjs";
import { existsSync } from "node:fs";
import path from "node:path";
import { FluxError, inFile } from "./errors.mjs";
import { createMarkdown } from "./markdown.mjs";

export const TEMPLATE_DIRS = ["_layouts", "_includes", "_partials", "_components"];
const DEFAULT_LAYOUT = "base";

/**
 * Renders pages from a site model. Create one per scan: templates are parsed
 * once and cached for the life of the renderer. Resolves once everything it
 * needs is loaded, so a missing Shiki is reported before any page renders.
 *
 * render(page) gives the page's HTML, with its layout. content(page) gives the
 * page's own content, without the layout: rendered once, when first needed,
 * and shared by both.
 */
export async function createRenderer(site, { markdown: markdownOptions = {}, warn } = {}) {
  const templateDirs = TEMPLATE_DIRS.map((dir) => path.join(site.root, dir)).filter((dir) =>
    existsSync(dir),
  );

  const liquid = new Liquid({
    // With no template folders, includes fail with "not found" instead of
    // reading arbitrary files from the project.
    root: templateDirs.length > 0 ? templateDirs : [path.join(site.root, "_includes")],
    extname: ".liquid",
    cache: true,
    strictFilters: true,
    // Dates without a time (2025-08-20) are midnight UTC; show them as written.
    timezoneOffset: 0,
  });

  const markdown = createMarkdown({ ...markdownOptions, warn });
  await markdown.ready;

  function findTemplate(name) {
    const file = name.endsWith(".liquid") ? name : `${name}.liquid`;
    for (const dir of templateDirs) {
      if (existsSync(path.join(dir, file))) return path.join(dir, file);
    }
    return null;
  }

  const contents = new Map();

  function content(page) {
    if (!contents.has(page)) contents.set(page, renderContent(page));
    return contents.get(page);
  }

  async function renderContent(page) {
    const context = { data: site.data, collections: site.collections, page: page.data };

    // Liquid only sees the body. Blank lines in place of the frontmatter make
    // the line numbers in its errors match the file.
    const padding = "\n".repeat(page.bodyOffset);
    const renderLiquid = async (source) => {
      const output = await liquid.parseAndRender(padding + source, context);
      return output.startsWith(padding) ? output.slice(padding.length) : output;
    };

    try {
      return page.type === "markdown"
        ? await markdown.render(page.body, renderLiquid)
        : await renderLiquid(page.body);
    } catch (error) {
      throw inFile(error, page.inputPath);
    }
  }

  async function render(page) {
    const context = { data: site.data, collections: site.collections, page: page.data };
    const html = await content(page);

    const requested = page.data.layout;
    if (requested === false) return html;

    const name = requested ?? DEFAULT_LAYOUT;
    if (typeof name !== "string") {
      throw new FluxError(`layout must be a template name or false`, { file: page.inputPath });
    }

    const layoutFile = findTemplate(name);
    if (!layoutFile) {
      // Only the implicit default may be missing: a plain HTML site needs no layout.
      if (requested === undefined) return html;
      const searched = TEMPLATE_DIRS.map((dir) => `${dir}/`).join(", ");
      throw new FluxError(`Layout "${name}" not found. Looked in ${searched}`, {
        file: page.inputPath,
      });
    }

    try {
      return await liquid.renderFile(name, { ...context, content: html });
    } catch (error) {
      throw inFile(error, path.relative(site.root, layoutFile));
    }
  }

  return { render, content };
}

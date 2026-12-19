# @terriblywise/flux

## 0.10.0

### Minor Changes

- 55075ed: New sites include an editable `AGENTS.md` with the same guide as the official Flux skill. Flux now excludes `AGENTS.md` and `CLAUDE.md` at the Vite root from pages and collections. If you published either file as a page, rename it or move it into a content folder.

## 0.9.2

### Patch Changes

- b297033: Update documentation links in the package READMEs and minimal starter to [flux.terriblywise.com](https://flux.terriblywise.com).

## 0.9.1

### Patch Changes

- b06ca98: Flux has moved from `@zetafield/flux` to `@terriblywise/flux`. For an existing site, run `npm uninstall @zetafield/flux` followed by `npm install --save-dev @terriblywise/flux`, then update your imports to `@terriblywise/flux`. To start a new site, run `npm create @terriblywise/flux`.

## 0.9.0

### Minor Changes

- ba5cf77: Faster edits in the dev server. After an edit, Flux reads only the changed pages again and reloads `_data` only when it changed; it no longer reads the whole site. On a benchmark site with 10,000 pages in folders of about 1,000, an edit shows in about a quarter of a second, down from about one second. Builds, including `vite build --watch`, still read the whole site each time.

  Fixed: an invalid frontmatter edit is reported again when the same invalid text comes back. Before, the dev server could accept it the second time.

## 0.8.1

### Patch Changes

- 07ce07e: Faster scans on large sites. On a benchmark site with 10,000 pages, the first page loads in under 3 seconds, down from 5.5 seconds. Edits appear in about 1.4 seconds, down from 3.6 seconds.

## 0.8.0

### Minor Changes

- 829b43f: Flux now needs Vite 8.4 or a later 8.x version, and Node.js 22.12 or higher. Vite 7 and Node.js 20, which reached its end of life in April 2026, are no longer supported. Upgrade with `npm install --save-dev vite@^8.4.0 @zetafield/flux@^0.8.0`. Content, layouts, data and Flux options don't change.

### Patch Changes

- 829b43f: The error for an entry set in the Vite config now names both of Vite 8's options for it: the top-level `input` and `build.rolldownOptions.input`.

## 0.7.1

### Patch Changes

- d99e343: Code samples in Markdown are shown as written, even when they contain Vite's HTML env syntax. Vite replaces `%BASE_URL%`, `%MODE%` and `%VITE_*%` anywhere in a page's HTML, so a code sample showing `%BASE_URL%feed.xml` showed `/feed.xml`. Flux now writes `%` in code blocks and inline code as `&#37;`, which shows as `%` and which Vite leaves alone. Outside code, Vite still replaces them.

## 0.7.0

### Minor Changes

- fdfd81e: Other plugins can read the site with `api.getSite()`, for feeds, sitemaps and other files made from your content.

  ```js
  const site = flux();
  // In another plugin's generateBundle:
  const { pages, collections, data } = await site.api.getSite();
  ```

  Pages look as they do in templates, with their frontmatter, `url`, `date` and `inputPath`, plus `content()`, which gives the page's content as HTML without its layout. Content is rendered once and shared with the page, so asking for it costs almost nothing. The site is read-only, and it is the one the build or dev server is using.

  The new [Feeds, Sitemaps and Search](https://flux.zetafield.com/recipes) page shows an RSS feed with the `feed` library, a sitemap, and search with Pagefind.

  **Breaking:** `url`, `inputPath` and `content` can no longer be set in a page's frontmatter. Flux sets the first two, so a page's own value was silently ignored, and `content` is the page's rendered content. A page that uses one now stops the build with a message naming the page and the field. Rename the field.

## 0.6.0

### Minor Changes

- aa7d9db: Flux works with more of Vite: `base`, inline module scripts and module imports of HTML files.
  - **Vite's `base`:** sites in a folder, like `base: "/docs/"` for a GitHub Pages project site, now work in development and builds. Page URLs in templates include the base: `{{ post.url }}` gives `/docs/blog/my-post`. Links you write yourself need the base too.
  - **Inline module scripts** in pages can import from the page's folder in development (`import "./demo.js"`), as they could in builds.
  - **Vite handles its own requests first.** Flux now runs after Vite's dev middlewares, so `import source from "./about.html?raw"` gives the file's source in development, as in builds. Vite and other plugins see the page's HTML file name, like `blog/post.html`, in development as in builds.
  - **Drafts and templates aren't served as files** in development. `/_draft.html` and `/_layouts/base.html` gave their source; they now give 404, as in the build.

- fd597ec: Build watch mode, Windows line endings and clearer errors.
  - **`vite build --watch`** rebuilds when pages, layouts, includes or data change, and builds new pages. Before, Markdown changes left `dist/` stale. With Vite 8, which keeps the pages a build started with, removing a page stops with a message to restart.
  - **Windows line endings (CRLF):** a Markdown page with CRLF line endings and a code sample failed to build. Line endings are now normalized when pages are read.
  - **A page and a `public/` file with the same output** (`example.md` and `public/example.html`) now stop the build and name both. Before, the page silently replaced the file.
  - Errors from rendering a page always name the page.

## 0.5.0

### Minor Changes

- a4c6f94: Markdown headings get ids, and sites can add marked extensions.
  - Headings get GitHub-style ids, so links like `#page-urls` work: `## Page URLs` becomes `<h2 id="page-urls">`. A repeated heading gets `-1`, `-2` and so on.
  - The new `markdown.extensions` option takes [marked extensions](https://marked.js.org/using_advanced#extensions), such as `marked-footnote`. Flux now renders with `marked.parse`, so extensions run exactly as marked runs them, including their hooks and `walkTokens`.

### Patch Changes

- a4c6f94: In development, other forms of a page's URL redirect to it, as most hosts do: `/blog` goes to `/blog/`, and `/about/` and `/about.html` go to `/about`. Before, they all served the page, so a relative link could work in development and break in production.

## 0.4.0

### Minor Changes

- a7124d7: Shiki is now an optional peer dependency, so sites that don't highlight code install about 20 MB less. See [Upgrading](https://flux.zetafield.com/upgrading).

  **Breaking changes**
  - To use `markdown.highlight`, install Shiki in your project: `npm install --save-dev shiki`. Without it, Flux stops and says how to install it.
  - Shiki is updated from 1 to 4. In the light theme, italic, bold and underline now come as CSS variables (`--shiki-light-font-style` and so on) instead of inline styles. If your light theme uses them, add the CSS from the upgrading guide.

  **Improvements**
  - Liquid errors in pages give the line in the file. Frontmatter and code blocks no longer shift the line number, and in dev, Vite's error overlay points to the line.
  - `marked` is updated from 12 to 18.

## 0.3.0

### Minor Changes

- 43b47a8: Flux is now a Vite plugin. Add `flux()` to `vite.config.js` and use `vite`, `vite build` and `vite preview`. See [Upgrading from 0.2](https://flux.zetafield.com/upgrading).

  **Breaking changes**
  - The `flux` command and `flux.config.js` are removed. Flux's options go in `flux({ ... })`; the rest of the old `vite` key moves to the top level of `vite.config.js`. A leftover `flux.config.js` stops with a message on how to migrate.
  - `vite` is now a peer dependency: install `vite` 7 or 8 next to Flux.
  - The build goes to Vite's `dist/` instead of `_site/`, and the dev server and preview use Vite's ports (5173 and 4173).
  - Drafts are included with the `drafts` option instead of `flux dev --draft`.
  - Date prefixes are removed from file names in every folder, so `blog/2025-08-15-welcome.md` is now at `/blog/welcome`.
  - A frontmatter `date` overrides the date in the file name. `page.date` is always a Date, formatted in UTC; use the `date` filter to show it.
  - `README.md` at the project root and HTML files in `public/` are no longer pages.
  - A folder's index page (`blog/index.md`) is not part of its own collection.
  - Data in `_data/` folders becomes nested objects: `_data/blog/authors.json` is `data.blog.authors`.
  - A missing layout named in frontmatter, an unknown Liquid filter, two files with the same URL, invalid JSON in `_data/` and invalid dates now stop the build and name the file.

  **Improvements**
  - Dev and build share one pipeline, so a page that works in dev works in production. There is no temporary build folder.
  - Builds are much faster: the project is scanned once, not once per page.
  - Every asset a page refers to is processed by Vite, wherever it lives, including stylesheets in `node_modules`.
  - In dev, errors show in Vite's error overlay and name the file.
  - `page.url` is available in templates.
  - Liquid never runs inside code, for every fence style. Shiki highlights any language it knows.
  - TypeScript finds the package's types.

## 0.2.0

### Minor Changes

- a61740e: feat: enhance Flux configuration options and markdown processing
  - Updated Flux configuration to support nested Vite options.
  - Enhanced markdown processing with code masking for better rendering.
  - Refactored FluxBuilder and related files to utilize new configuration structure.
  - Improved website styles and typography for better visual consistency.

## 0.1.1

### Patch Changes

- 5300bb6: fix: enhance content rendering with layout template checks

## 0.1.0

### Minor Changes

- fb50317: Initial release of Flux static site generator
  - **@zetafield/flux**: Core static site generator with Vite + LiquidJS
    - Build tool architecture orchestrating Vite
    - Support for Markdown and HTML content with frontmatter
    - Liquid templating with layout inheritance
    - Smart asset handling (public/ vs assets/ folders)
    - Collections based on directory structure
    - Development server with hot reloading
    - Clean URLs and draft support
  - **@zetafield/create-flux**: Interactive scaffolding tool
    - Package manager detection (npm, pnpm, yarn, bun)
    - Three template options (Empty, Minimal, Blog)
    - File-based template system
    - Interactive prompts with validation
    - Automatic dependency installation

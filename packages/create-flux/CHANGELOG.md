# @terriblywise/create-flux

## 0.4.0

### Minor Changes

- 55075ed: New sites include an editable `AGENTS.md` with the same guide as the official Flux skill. Flux now excludes `AGENTS.md` and `CLAUDE.md` at the Vite root from pages and collections. If you published either file as a page, rename it or move it into a content folder.

## 0.3.3

### Patch Changes

- b297033: Update documentation links in the package READMEs and minimal starter to [flux.terriblywise.com](https://flux.terriblywise.com).

## 0.3.2

### Patch Changes

- b06ca98: Flux has moved from `@zetafield/flux` to `@terriblywise/flux`. For an existing site, run `npm uninstall @zetafield/flux` followed by `npm install --save-dev @terriblywise/flux`, then update your imports to `@terriblywise/flux`. To start a new site, run `npm create @terriblywise/flux`.

## 0.3.1

### Patch Changes

- 7f4c21a: The starters' links work when the site is in a folder. The navigation, the blog's back link and the demo post's home link start with `%BASE_URL%`, which Vite replaces with `base`, so setting `base: "/docs/"` no longer breaks them.

## 0.3.0

### Minor Changes

- 829b43f: create-flux needs Node.js 22.12 or higher, and new sites get Vite `^8.4.0`, the version Flux 0.8 needs.

## 0.2.3

### Patch Changes

- fd597ec: In a pnpm workspace, the new site depends on `workspace:*` only when the workspace has `@zetafield/flux` in it. Before, any pnpm workspace got `workspace:*`, so installing failed in workspaces without Flux.

## 0.2.2

### Patch Changes

- a4c6f94: The help text's examples pass `--yes` after `--`. npm reads a bare `-y` as its own flag, so the prompts still appeared.

## 0.2.1

### Patch Changes

- a7124d7: - With `--yes`, the project is named after its folder: `my-blog` stays `my-blog`, instead of becoming `my-flux-site`.
  - The blog template installs Shiki, which code highlighting now needs, and its CSS shows italic and bold in highlighted code.

## 0.2.0

### Minor Changes

- d283f85: New sites use the Flux Vite plugin: a `vite.config.js` with `flux()`, `vite` in `devDependencies` and plain `vite` scripts.
  - Add `--template` to choose a template without prompts.
  - Fix images such as `favicon.png` being corrupted in new sites.
  - Fix `.gitignore` missing from new sites.
  - Fix project names with quotes breaking `_data/site.json`.
  - Dates in the blog template use the `date` filter.

## 0.1.1

### Patch Changes

- b237abf: fix: improve blog template structure and styling
  - Updated blog layout and header for better navigation.
  - Enhanced CSS with variables for improved theming and consistency.
  - Refined Markdown rendering in blog posts and added new favicon assets.
  - Introduced a function to fetch the latest package version dynamically.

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

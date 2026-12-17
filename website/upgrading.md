---
title: Upgrading
---

## Moving to @terriblywise

If your site uses `@zetafield/flux`, replace it with `@terriblywise/flux` by running these commands in your project directory.

```bash
npm uninstall @zetafield/flux
npm install --save-dev @terriblywise/flux
```

Update the import in `vite.config.js` and anywhere else you import Flux.

```js
import { flux } from "@terriblywise/flux";
```

For a new site, run `npm create @terriblywise/flux`.

## From 0.8 to 0.9

Flux 0.9 keeps your content, layouts and plugin options unchanged. If you're also switching npm scopes, follow the steps above to update your imports.

```bash
npm install --save-dev @terriblywise/flux@^0.9.0
```

In the dev server, editing a page now reads only that page again instead of the whole site, and global data is reloaded only when a file in `_data` changes. In our benchmark, on a Linux server with 10,000 pages in folders of about 1,000, an edit showed in about a quarter of a second instead of about one. Times vary by system, and very large folders can be slower to edit on some systems; see [Development and Production](/concepts#development-and-production). Builds still read the whole site each time.

An invalid frontmatter edit is now reported every time. Before, if the same invalid text came back after a fix, the dev server could accept it.

## From 0.7 to 0.8

Flux 0.8 needs Vite 8.4 or a later 8.x version, and Node.js 22.12 or higher. Vite 7 and Node.js 20 are no longer supported. Node.js 20 reached its end of life in April 2026.

Upgrade Vite and Flux together:

```bash
npm install --save-dev vite@^8.4.0 @terriblywise/flux
```

Your content, layouts, data and Flux options stay as they are. If your `vite.config.js` has other plugins, check that they support Vite 8. For changes in Vite itself, see [Vite's migration guide](https://vite.dev/guide/migration).

## From 0.3 to 0.4

Code highlighting now needs [Shiki](https://shiki.style/) installed in your project. Flux no longer installs it for everyone, which makes installs about 20 MB smaller for sites that don't highlight code.

If your `vite.config.js` has `markdown: { highlight: true }`, install Shiki:

```bash
npm install --save-dev shiki
```

Without it, Flux stops and tells you to install it.

Shiki 4 also gives italic, bold and underline in the light theme as CSS variables, where Shiki 1 wrote them directly. If your light theme uses italic comments or bold keywords, add this to your CSS to keep them:

```css
.shiki span {
  font-style: var(--shiki-light-font-style);
  font-weight: var(--shiki-light-font-weight);
  text-decoration: var(--shiki-light-text-decoration);
}
```

## From 0.2 to 0.3

Flux 0.3 is a [Vite](https://vite.dev) plugin. The `flux` command and `flux.config.js` are gone: you add `flux()` to `vite.config.js` and use Vite's own commands. Your content, layouts and data stay as they are.

### 1. Install Vite and the New Flux

```bash
npm install --save-dev vite @terriblywise/flux@latest
```

### 2. Update the Scripts

In `package.json`:

```json
{
  "scripts": {
    "dev": "vite",
    "build": "vite build",
    "preview": "vite preview"
  }
}
```

### 3. Move `flux.config.js` to `vite.config.js`

Flux's options go into `flux()`. Whatever was under the `vite` key moves to the top level.

Before, `flux.config.js`:

```js
import { defineConfig } from "@zetafield/flux";
import tailwind from "@tailwindcss/vite";

export default defineConfig({
  markdown: { highlight: true },
  vite: {
    plugins: [tailwind()],
  },
});
```

After, `vite.config.js`:

```js
import tailwind from "@tailwindcss/vite";
import { flux } from "@terriblywise/flux";
import { defineConfig } from "vite";

export default defineConfig({
  plugins: [flux({ markdown: { highlight: true } }), tailwind()],
});
```

Then delete `flux.config.js`. Until you do, Flux stops with a message, so options are never ignored without you knowing.

### 4. Check the Output Folder and Ports

The build now goes to Vite's `dist/` instead of `_site/`. Either update your host's output directory setting, or keep `_site`:

```js
export default defineConfig({
  plugins: [flux()],
  build: { outDir: "_site" },
});
```

In `.gitignore`, replace `_site` and `_temp` with `dist`.

The dev server now runs at `http://localhost:5173` and the preview at `http://localhost:4173`. To keep the old ports, set `server.port: 3589` and `preview.port: 4589`.

### 5. Drafts

`flux dev --draft` is now an option:

```js
flux({ drafts: process.env.DRAFTS === "1" });
```

Preview drafts with `DRAFTS=1 npm run dev`.

### What Else Changed

#### URLs of dated posts in folders

Date prefixes are now removed in every folder, not only at the root. `blog/2025-08-15-welcome.md` moves from `/blog/2025-08-15-welcome` to `/blog/welcome`. If people link to the old URLs, add redirects on your host.

#### Dates

- `page.date` is now always a date, so `{{ page.date }}` prints a long date string. Format it with the `date` filter: `{{ page.date | date: '%B %d, %Y' }}`.
- A `date` in the frontmatter now overrides the date in the filename.

#### Pages

- `README.md` at the root of the project is no longer a page.
- HTML files in `public/` are no longer pages. They are copied as-is.
- A folder's own index page, like `blog/index.md`, is no longer part of `collections.blog`.

#### Data

Files in folders under `_data/` become nested objects: `_data/blog/authors.json` is `data.blog.authors`, not `data["blog.authors"]`.

#### Templates

`page.url` is now available in templates, so checks like `{% if page.url == item.url %}` work.

#### Errors

Some mistakes that used to be ignored now stop the build and name the file:

- A layout named in the frontmatter that doesn't exist. Pages without a `layout` still fall back to no layout when `_layouts/base.liquid` is missing.
- An unknown Liquid filter
- Two files with the same URL
- Invalid JSON in `_data/` or an invalid date

#### Assets

Every stylesheet, script and image a page refers to is now processed by Vite, wherever it lives, not only files in `assets/`. Built assets go to `dist/assets/` with hashed names.

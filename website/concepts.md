---
title: Core Concepts
---

Flux is a content layer for Vite. It turns Markdown and HTML into pages, and Vite does everything else: the dev server, bundling, CSS, images and the build. If Vite or a Vite plugin can do something, Flux leaves it to them.

## File-Based Routing

Every `.md` and `.html` file in your project becomes a page. Its path becomes the URL:

- `index.md` → `/`
- `about.md` → `/about`
- `blog/index.md` → `/blog/`
- `blog/2025-08-15-my-post.md` → `/blog/my-post`
- `docs/advanced/config.md` → `/docs/advanced/config`

Each page is built to an HTML file with the same path: `about.md` becomes `about.html`, and `blog/index.md` becomes `blog/index.html`.

These files are not pages:

- `README.md`, `AGENTS.md` and `CLAUDE.md` at the Vite root. Files with those names in content folders are still pages.
- Anything in `public/`, `node_modules/` or the build output (`dist/`)
- Anything in a folder that starts with `_`, such as `_layouts/` and `_data/`
- Drafts: files that start with `_`, unless drafts are turned on

Two files can't share a URL. If `about.md` and `about.html` both exist, Flux stops and names both.

In development, other forms of a page's URL redirect to it, as most hosts do: `/blog` goes to `/blog/`, and `/about/` and `/about.html` go to `/about`. Relative links then resolve the same way as in production.

## Templates and Layouts

Templates use the [Liquid](https://liquidjs.com/) language. Flux looks for them in these folders, in this order:

- `_layouts/`
- `_includes/`
- `_partials/`
- `_components/`

Pick the names you like. They all work the same way: any template in them can be a layout or an include.

### Layouts

A layout wraps a page. The page's content goes where the layout says `{{ content }}`:

**`_layouts/base.liquid`**:

<!-- prettier-ignore -->
```liquid
<!doctype html>
<html>
  <head>
    <title>{{ page.title }}</title>
  </head>
  <body>
    <main>
      {% block content %}{{ content }}{% endblock %}
    </main>
  </body>
</html>
```

Pages use `base` if it exists. Choose another layout with `layout: post` in the frontmatter, or none with `layout: false`. A layout that is named but doesn't exist stops the build with an error.

### Layout Inheritance

A layout can extend another one by filling its blocks:

**`_layouts/post.liquid`**:

```liquid
{% layout 'base' %}

{% block content %}
<article>
  <h1>{{ page.title }}</h1>
  <time>{{ page.date | date: '%B %d, %Y' }}</time>
  {{ content }}
</article>
{% endblock %}
```

### Includes

Reuse a piece of a page with `include`. This renders `_components/header.liquid`:

```liquid
{% include 'header' %}
```

### Headings

Markdown headings get ids the way GitHub makes them, so you can link to a section. `## Page URLs` becomes `<h2 id="page-urls">`, and a second heading with the same text gets `-1` added. Link to it with `[Page URLs](#page-urls)`, or from another page with `/deploy#page-urls`.

### Liquid in Markdown

Markdown pages can use Liquid too, for loops, includes and data. Liquid runs before Markdown, but never inside code: code blocks and inline code are always shown exactly as written. Vite's `%BASE_URL%`-style replacements in HTML don't change them either.

## Template Variables

Templates have three variables: `data`, `page` and `collections`.

### `data`

JSON files in `_data/` become `data`. Folders become nested objects:

- `_data/site.json` → `{{ data.site.title }}`
- `_data/blog/authors.json` → `{{ data.blog.authors }}`

### `page`

The current page: everything in its frontmatter, plus:

- `{{ page.url }}`: its URL, like `/blog/my-post`. With Vite's `base`, it includes the base: `/docs/blog/my-post`. See [Sites in a Folder](/deploy#sites-in-a-folder).
- `{{ page.date }}`: its date, from the frontmatter or the filename
- `{{ page.inputPath }}`: its file, like `blog/2025-08-15-my-post.md`

Flux sets `url` and `inputPath`, and `content` is the page's rendered content, so a page can't use these names in its frontmatter. Flux stops and names the page if one does.

`page.date` is a date, so format it with the `date` filter: `{{ page.date | date: '%Y-%m-%d' }}`. Dates without a time are shown as written, whatever the time zone.

### `collections`

Pages are grouped by their top folder:

```
.
├── index.md           # collections.root
├── about.md           # collections.root
├── blog/
│   ├── index.md       # the blog's own page, not in collections.blog
│   ├── post-1.md      # collections.blog
│   └── post-2.md      # collections.blog
└── projects/
    └── project-a.md   # collections.projects
```

`collections.all` has every page. Each collection is sorted newest first, and pages without a date come last. Each entry has the page's frontmatter, `url`, `date` and `inputPath`.

```liquid
{% for post in collections.blog %}
  <h2>
    <a href="{{ post.url }}">{{ post.title }}</a>
  </h2>
{% endfor %}
```

The folder names `all` and `root` are reserved for these two collections.

## Assets

### Processed by Vite

Vite processes every stylesheet, script and image a page refers to, wherever it lives in the project, and gives it a hashed file name:

- `assets/css/main.css` → `dist/assets/main-abc123.css`
- `assets/js/app.js` → `dist/assets/app-def456.js`

An `assets/` folder is a convention, not a rule. You can also link files from packages: `<link rel="stylesheet" href="/node_modules/modern-normalize/modern-normalize.css">` works in development and in the build.

### `public/`: Copied As-Is

Files in `public/` are copied without changes:

- `public/robots.txt` → `dist/robots.txt`
- `public/favicon.ico` → `dist/favicon.ico`

Use it for files that need their exact names.

A page and a file in `public/` can't have the same output: if `example.md` and `public/example.html` both exist, Flux stops and names both.

## Configuration

Flux's options go in `vite.config.js`. Everything else there is [Vite's configuration](https://vite.dev/config/):

```js
import tailwind from "@tailwindcss/vite";
import { flux } from "@terriblywise/flux";
import { defineConfig } from "vite";

export default defineConfig({
  plugins: [
    flux({
      markdown: {
        // Code highlighting, with Shiki installed
        highlight: true,
        themeLight: "light-plus",
        themeDark: "tokyo-night",
      },
      // Include drafts (files that start with _)
      drafts: false,
      // More files that are not pages, as globs
      ignore: ["notes/**"],
    }),
    tailwind(),
  ],
});
```

Code highlighting uses [Shiki](https://shiki.style/). It's a separate install, so sites that don't highlight code stay smaller:

```bash
npm install --save-dev shiki
```

If `highlight` is on and Shiki isn't installed, Flux stops and tells you to install it.

Shiki gives each token's color directly, but italic, bold and underline come as CSS variables, one set per theme. Add this to your CSS so they show:

```css
.shiki span {
  font-style: var(--shiki-light-font-style);
  font-weight: var(--shiki-light-font-weight);
  text-decoration: var(--shiki-light-text-decoration);
}
```

For dark mode, use the matching `--shiki-dark-…` variables, plus `--shiki-dark` for the color and `--shiki-dark-bg` for the background. The [Shiki docs](https://shiki.style/guide/dual-themes) show the full setup.

### More Markdown Syntax

Flux reads Markdown with [marked](https://marked.js.org/), so marked's [extensions](https://marked.js.org/using_advanced#extensions) add syntax that plain Markdown doesn't have. For footnotes, install [marked-footnote](https://www.npmjs.com/package/marked-footnote) and pass it in `markdown.extensions`:

```js
import { flux } from "@terriblywise/flux";
import markedFootnote from "marked-footnote";
import { defineConfig } from "vite";

export default defineConfig({
  plugins: [flux({ markdown: { extensions: [markedFootnote()] } })],
});
```

Extensions apply after Flux's own heading ids and code highlighting, so one that renders headings or code replaces Flux's.

## Development and Production

The same pipeline runs for both, so a page that works in development works in production.

**Development** (`npm run dev`):

- Pages are rendered when you open them
- The browser reloads when a page, layout or data file changes
- When you edit a page, Flux reads only that page again, so large sites stay quick to edit. Global data is reloaded when a file in `_data` changes
- Errors show in the browser, naming the file

**Production** (`npm run build`):

- Every page is rendered once and handed to Vite
- Vite bundles, minifies and hashes the assets
- The output goes to `dist/`

Very large folders can slow down edits on some systems, because Vite's file watcher may need to check the other files in the changed file's folder. If edits feel slow, try splitting posts into smaller folders, such as `blog/2025/`. These posts still belong to `collections.blog`, and `blog/2025/post.md` is at `/blog/2025/post`.

To rebuild `dist/` whenever something changes, run `vite build --watch`. Changed and new pages, layouts and data are rebuilt. After removing a page, restart it: Vite keeps building the pages it started with, so Flux stops with an error naming the removed page.

## Errors

Flux stops and names the file instead of guessing. These are errors:

- A layout that doesn't exist
- Two files with the same URL
- Invalid JSON in `_data/`
- An invalid date
- A Liquid syntax error or an unknown filter

Next steps:

- [Quick Start](/quick-start) guide
- [Deployment](/deploy) options

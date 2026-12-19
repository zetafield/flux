# Flux

**The native web, powered by [Vite](https://vite.dev).**

Write Markdown and HTML. Flux turns them into pages; Vite does the rest.

- **HTML-first.** Every page is a real HTML file. No components, no hydration, no client JavaScript from Flux.
- **Content-ready.** Markdown, layouts, collections and data, with no setup.
- **Transparent.** What you write is what ships. No hidden steps, and errors are loud.

Flux is a content layer for Vite, not another web framework. See [PRINCIPLES.md](./PRINCIPLES.md) for what that means in practice. If you need components or client-side rendering, use a framework like [Astro](https://astro.build/).

Output is static files that deploy anywhere: GitHub Pages, Netlify, Vercel, Cloudflare Pages, AWS S3, or any VPS.

## Getting Started

Create a new site:

```bash
npm create @terriblywise/flux
```

Then start the dev server:

```bash
cd your-project-name
npm install
npm run dev
```

Open `http://localhost:5173` and start building.

### Add Flux to a Vite Project

```bash
npm install --save-dev vite @terriblywise/flux
```

```js
// vite.config.js
import { flux } from "@terriblywise/flux";
import { defineConfig } from "vite";

export default defineConfig({
  plugins: [flux()],
});
```

Use Vite's own commands: `vite`, `vite build` and `vite preview`.

## Templates

`npm create @terriblywise/flux` offers three starting points:

- **Empty**: project files without pages or layouts
- **Minimal**: a homepage, an about page and a layout (default)
- **Blog**: a blog with dated posts, layouts and code highlighting

## Building with AI

Every starter includes an editable [AGENTS.md guide](./packages/create-flux/skills/flux/references/site.md) in the site root. For an existing site, follow the [setup instructions](https://flux.terriblywise.com/installation#building-with-ai) before adding agent files.

To use the [Flux skill](./packages/create-flux/skills/flux), copy the whole `flux` folder, including `references/`, into your agent's skills directory. For example, ask “Use $flux to build a portfolio with a page for each project and a shared project index.”

For tools that read URLs, use the [site guide and documentation index](https://flux.terriblywise.com/llms.txt) or the [full documentation](https://flux.terriblywise.com/llms-full.txt).

## Project Structure

```
.
├── index.md              # /
├── about.md              # /about
├── blog/
│   └── 2025-08-15-hello.md   # /blog/hello
├── assets/               # Stylesheets, scripts and images, processed by Vite
├── public/               # Copied as-is
├── _layouts/             # Layouts
│   └── base.liquid
├── _includes/            # Includes
├── _data/                # Global data
│   └── site.json         # data.site
├── vite.config.js
└── package.json
```

## How Content Works

Flux turns [Markdown and HTML content](https://flux.terriblywise.com/concepts#file-based-routing) into pages. Frontmatter holds data about the page:

```markdown
---
title: About
---

Welcome! This is our about page.
```

## Templates

Templates use [Liquid](https://liquidjs.com/):

```liquid
<h1>{{ page.title }}</h1>
<p>Welcome to {{ data.site.name }}!</p>

{% for post in collections.blog %}
  <h2>
    <a href="{{ post.url }}">{{ post.title }}</a>
  </h2>
  <time>{{ post.date | date: '%B %d, %Y' }}</time>
{% endfor %}
```

## Options

Flux's options go in `flux()`. The rest of `vite.config.js` is [Vite's configuration](https://vite.dev/config/):

```js
import tailwind from "@tailwindcss/vite";
import { flux } from "@terriblywise/flux";
import { defineConfig } from "vite";

export default defineConfig({
  plugins: [
    flux({
      markdown: {
        highlight: true,
        themeLight: "light-plus",
        themeDark: "tokyo-night",
      },
      drafts: false,
    }),
    tailwind(),
  ],
});
```

Code highlighting uses [Shiki](https://shiki.style/), which you install only if you use it: `npm install --save-dev shiki`.

## Feeds, Sitemaps and Search

Flux leaves these to established tools, and gives them your site. `flux().api.getSite()` returns the pages, collections and data, with each page's rendered content, for libraries such as [feed](https://github.com/jpmonette/feed). [Pagefind](https://pagefind.app/) adds search with no setup. See [Feeds, Sitemaps and Search](https://flux.terriblywise.com/recipes).

## Deployment

`npm run build` writes static files to `dist/`. Deploy them anywhere: Netlify, Vercel, Cloudflare Pages, GitHub Pages or your own server.

## Requirements

- Node.js 22.12 or higher
- Vite 8.4 or a later 8.x version

## Documentation

- [Installation](https://flux.terriblywise.com/installation)
- [Quick Start](https://flux.terriblywise.com/quick-start)
- [Core Concepts](https://flux.terriblywise.com/concepts)
- [Deploy Your Site](https://flux.terriblywise.com/deploy)
- [Feeds, Sitemaps and Search](https://flux.terriblywise.com/recipes)
- [Upgrading](https://flux.terriblywise.com/upgrading)

## Contributing

Found a bug or have an idea? Check out our [GitHub Issues](https://github.com/terriblywise/flux/issues).

### Documentation site

Run `pnpm install --frozen-lockfile` at the repository root, then `pnpm site:dev` to work on the docs.
Run `pnpm site:build` to generate the static files in `website/_site`.

Edit [the shared site guide](./packages/create-flux/skills/flux/references/site.md) once for the skill, future starters and both text files. The docs site uses [the navigation](./website/_data/nav.json) to select and order the Markdown pages in the full version.

Cloudflare Workers Builds connects to `terriblywise/flux` through the Cloudflare GitHub App.
On pushes to `main`, it runs `pnpm site:build` and then `pnpm site:deploy` from the repository
root to update [flux.terriblywise.com](https://flux.terriblywise.com). Branch previews are off.

The site describes the version on npm, so it isn't deployed while changesets on `main` are waiting
to be released. The build still passes, and its log says what it's waiting for. Merging the release
PR deploys everything that waited. To deploy sooner, including docs for unreleased changes, run
`pnpm site:build` and then `pnpm site:deploy --force` while logged in to Cloudflare.

## License

[MIT](./LICENSE)

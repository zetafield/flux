---
title: Flux - The native web, powered by Vite
---

**The native web, powered by [Vite](https://vite.dev).**

Write Markdown and HTML. Flux turns them into pages; Vite does the rest.

- **HTML-first.** Every page is a real HTML file. No components, no hydration, no client JavaScript from Flux.
- **Content-ready.** Markdown, layouts, collections and data, with no setup.
- **Transparent.** What you write is what ships. No hidden steps, and errors are loud.

Flux is a content layer for Vite, not another web framework. If you need components or client-side rendering, use a framework like [Astro](https://astro.build/).

Output is static files that deploy anywhere: GitHub Pages, Netlify, Vercel, Cloudflare Pages, AWS S3, or any VPS.

## One Plugin

Flux is a Vite plugin. Add it to `vite.config.js`, write your pages, and use Vite's own `dev`, `build` and `preview`:

```js
import { flux } from "@terriblywise/flux";
import { defineConfig } from "vite";

export default defineConfig({
  plugins: [flux()],
});
```

## Getting Started

Start with [installation](/installation) or jump into the [quick start guide](/quick-start). Coming from an earlier version? See [Upgrading](/upgrading).

Build your first site in minutes and learn web development concepts along the way.

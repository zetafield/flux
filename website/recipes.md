---
title: Feeds, Sitemaps and Search
---

Flux doesn't build feeds, sitemaps or search itself. Established libraries do that well, and Flux gives them your site: its pages, collections and data, the same as your templates see.

## The Site API

Keep the Flux plugin in a variable, and ask it for the site with `getSite()`:

```js
import { flux } from "@terriblywise/flux";
import { defineConfig } from "vite";

const site = flux();

export default defineConfig({
  plugins: [
    site,
    {
      name: "my-file",
      apply: "build",
      async generateBundle() {
        const { pages, collections, data } = await site.api.getSite();
        // Make a file, and add it to the output:
        this.emitFile({ type: "asset", fileName: "my-file.txt", source: "..." });
      },
    },
  ],
});
```

`getSite()` gives the site the build is using, without reading it again:

- `pages`: every page, in file order
- `collections`: `all`, `root` and one per top folder, newest first, as in templates
- `data`: the files in `_data`

Each page looks like `page` and `post` in templates: its frontmatter, plus `url` (with Vite's [`base`](/deploy#sites-in-a-folder)), `date` and `inputPath`. It also has `content()`, which gives its content as HTML, without the layout. Content is rendered once and shared with the page itself, so asking for it costs almost nothing.

Everything is read-only, so plugins can't change what other plugins see. Dates are copies: changing one changes only your copy.

Call it in a plugin hook, such as `generateBundle`. `this.emitFile` puts the file in `dist/`, and `apply: "build"` leaves the plugin out of development.

## RSS Feed

The [feed](https://github.com/jpmonette/feed) library writes RSS, Atom and JSON Feed. Vite's own blog uses it.

```bash
npm install --save-dev feed
```

```js
import { flux } from "@terriblywise/flux";
import { Feed } from "feed";
import { defineConfig } from "vite";

const siteUrl = "https://example.com";
const site = flux();

export default defineConfig({
  plugins: [
    site,
    {
      name: "feed",
      apply: "build",
      async generateBundle() {
        const { collections, data } = await site.api.getSite();
        const home = new URL(this.environment.config.base, siteUrl).href;
        const feed = new Feed({
          title: data.site.name,
          description: data.site.description,
          id: home,
          link: home,
          copyright: "",
        });
        for (const post of collections.blog.slice(0, 20)) {
          const link = new URL(post.url, siteUrl).href;
          feed.addItem({
            title: post.title,
            id: link,
            link,
            date: post.date,
            content: (await post.content()).replaceAll("%BASE_URL%", home),
          });
        }
        this.emitFile({ type: "asset", fileName: "feed.xml", source: feed.rss2() });
      },
    },
  ],
});
```

The title and description come from `_data/site.json`, as in the blog starter. `siteUrl` is your domain alone: page URLs already include Vite's `base`, and `home` adds it for the site's home page.

`post.content()` is the post's HTML before Vite sees it, so links written with `%BASE_URL%`, like the blog starter's, still have it. Feed readers need full URLs, so the recipe replaces it with `home`.

For Atom or JSON Feed, use `feed.atom1()` or `feed.json1()`. Then point to the feed from your layout's `<head>`:

```html
<link rel="alternate" type="application/rss+xml" title="My Blog" href="%BASE_URL%feed.xml" />
```

`content()` is your HTML before Vite processes it. Images that Vite bundles, such as `![Photo](./photo.jpg)`, don't have their final URLs there. For images in a feed, put them in `public/` and link to them with absolute paths: `![Photo](/images/photo.jpg)`.

## Sitemap

A sitemap lists your pages' URLs. It's a few lines over `pages`:

```js
{
  name: "sitemap",
  apply: "build",
  async generateBundle() {
    const { pages } = await site.api.getSite();
    const urls = pages
      .filter((page) => page.sitemap !== false)
      .map((page) => {
        const loc = new URL(page.url, siteUrl).href.replaceAll("&", "&amp;");
        const lastmod = page.date ? `<lastmod>${page.date.toISOString().slice(0, 10)}</lastmod>` : "";
        return `  <url><loc>${loc}</loc>${lastmod}</url>`;
      });
    const xml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.join("\n")}
</urlset>
`;
    this.emitFile({ type: "asset", fileName: "sitemap.xml", source: xml });
  },
}
```

Add it to `plugins` next to `site`, as in the feed example. Pages with `sitemap: false` in their frontmatter are left out. The URLs are the pages' own, so a folder's index page is listed as `/blog/`, the URL your host serves it at.

To tell search engines where it is, add it to `public/robots.txt`:

```text
Sitemap: https://example.com/sitemap.xml
```

## Search

[Pagefind](https://pagefind.app/) indexes your built pages and searches them in the browser, with no server. It needs nothing from Flux: run it after the build.

```bash
npm install --save-dev pagefind
```

```json
{
  "scripts": {
    "build": "vite build && pagefind --site dist"
  }
}
```

Add a search page, such as `search.html`:

```html
---
title: Search
---

<link href="%BASE_URL%pagefind/pagefind-ui.css" rel="stylesheet" vite-ignore />
<script src="%BASE_URL%pagefind/pagefind-ui.js" vite-ignore></script>
<div id="search"></div>
<script>
  window.addEventListener("DOMContentLoaded", () => {
    new PagefindUI({ element: "#search" });
  });
</script>
```

Pagefind's files only exist after the build, so `vite-ignore` tells Vite to leave these two tags alone. Vite still fills in `%BASE_URL%`, so they work in a [site in a folder](/deploy#sites-in-a-folder), and Pagefind's results link under the same folder. To index only your content and not the navigation, add `data-pagefind-body` to the element around `{{ content }}` in your layout.

Search works in `vite preview` after `npm run build`, not in development.

## In a Plugin Package

A plugin published on its own can find Flux among the site's plugins:

```js
export function myPlugin() {
  let flux;
  return {
    name: "my-plugin",
    configResolved(config) {
      flux = config.plugins.find((plugin) => plugin.name === "flux")?.api;
    },
    async generateBundle() {
      const site = await flux.getSite();
      // ...
    },
  };
}
```

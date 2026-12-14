---
"@zetafield/flux": minor
---

Other plugins can read the site with `api.getSite()`, for feeds, sitemaps and other files made from your content.

```js
const site = flux();
// In another plugin's generateBundle:
const { pages, collections, data } = await site.api.getSite();
```

Pages look as they do in templates, with their frontmatter, `url`, `date` and `inputPath`, plus `content()`, which gives the page's content as HTML without its layout. Content is rendered once and shared with the page, so asking for it costs almost nothing. The site is read-only, and it is the one the build or dev server is using.

The new [Feeds, Sitemaps and Search](https://flux.zetafield.com/recipes) page shows an RSS feed with the `feed` library, a sitemap, and search with Pagefind.

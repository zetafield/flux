---
"@zetafield/flux": minor
---

Flux is now a Vite plugin. Add `flux()` to `vite.config.js` and use `vite`, `vite build` and `vite preview`. See [Upgrading from 0.2](https://flux.zetafield.com/upgrading).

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

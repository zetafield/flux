---
"@zetafield/flux": minor
---

Add `flux()`, an experimental Vite plugin, at `@zetafield/flux/next`.

Flux becomes a content layer for Vite: add `flux()` to `vite.config.js` and use `vite`, `vite build` and `vite preview`. Dev and build share one pipeline, so a page that works in dev works in production. The existing `flux` CLI is unchanged.

Compared with the CLI:

- Builds are much faster: the project is scanned once, not once per page.
- Errors are loud: a missing layout, two files with the same URL, invalid JSON in `_data/` or an invalid date stop the build and name the file. In dev they show in Vite's error overlay.
- Assets resolve the same way in dev and build, including stylesheets from `node_modules`.
- `README.md` and HTML in `public/` are no longer pages.
- Date prefixes are stripped in any folder, and a frontmatter `date` overrides the filename. `page.date` is always a Date, formatted in UTC.
- `page.url` is available in templates.
- A folder's index page (`blog/index.md`) is not part of its own collection.
- Liquid never runs inside code, for every fence style, and Shiki highlights any language it knows.

Also fixes TypeScript type resolution for the package (`types` now comes first in `exports`).

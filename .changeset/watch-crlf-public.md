---
"@zetafield/flux": minor
---

Build watch mode, Windows line endings and clearer errors.

- **`vite build --watch`** rebuilds when pages, layouts, includes or data change, and builds new pages. Before, Markdown changes left `dist/` stale. With Vite 8, which keeps the pages a build started with, removing a page stops with a message to restart.
- **Windows line endings (CRLF):** a Markdown page with CRLF line endings and a code sample failed to build. Line endings are now normalized when pages are read.
- **A page and a `public/` file with the same output** (`example.md` and `public/example.html`) now stop the build and name both. Before, the page silently replaced the file.
- Errors from rendering a page always name the page.

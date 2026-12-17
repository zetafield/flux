---
"@terriblywise/flux": minor
---

Faster edits in the dev server. After an edit, Flux reads only the changed pages again and reloads `_data` only when it changed; it no longer reads the whole site. On a benchmark site with 10,000 pages in folders of about 1,000, an edit shows in about a quarter of a second, down from about one second. Builds, including `vite build --watch`, still read the whole site each time.

Fixed: an invalid frontmatter edit is reported again when the same invalid text comes back. Before, the dev server could accept it the second time.

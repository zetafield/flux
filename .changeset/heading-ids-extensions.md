---
"@zetafield/flux": minor
---

Markdown headings get ids, and sites can add marked extensions.

- Headings get GitHub-style ids, so links like `#page-urls` work: `## Page URLs` becomes `<h2 id="page-urls">`. A repeated heading gets `-1`, `-2` and so on.
- The new `markdown.extensions` option takes [marked extensions](https://marked.js.org/using_advanced#extensions), such as `marked-footnote`. Flux now renders with `marked.parse`, so extensions run exactly as marked runs them, including their hooks and `walkTokens`.

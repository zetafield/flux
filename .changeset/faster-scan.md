---
"@zetafield/flux": patch
---

Faster scans on large sites. Flux reads every page when the dev server starts and again after each edit; that read is now about ten times faster. On a 10,000-page site, an edit shows in the dev server in about 1.3 seconds instead of 3.6, and the first page loads in about 2.4 seconds instead of 5.5.

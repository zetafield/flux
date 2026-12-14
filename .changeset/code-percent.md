---
"@zetafield/flux": patch
---

Code samples in Markdown are shown as written, even when they contain Vite's HTML env syntax. Vite replaces `%BASE_URL%`, `%MODE%` and `%VITE_*%` anywhere in a page's HTML, so a code sample showing `%BASE_URL%feed.xml` showed `/feed.xml`. Flux now writes `%` in code blocks and inline code as `&#37;`, which shows as `%` and which Vite leaves alone. Outside code, Vite still replaces them.

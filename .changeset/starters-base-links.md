---
"@zetafield/create-flux": patch
---

The starters' links work when the site is in a folder. The navigation, the blog's back link and the demo post's home link start with `%BASE_URL%`, which Vite replaces with `base`, so setting `base: "/docs/"` no longer breaks them.

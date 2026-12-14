---
"@zetafield/flux": patch
---

In development, other forms of a page's URL redirect to it, as most hosts do: `/blog` goes to `/blog/`, and `/about/` and `/about.html` go to `/about`. Before, they all served the page, so a relative link could work in development and break in production.

---
"@zetafield/flux": minor
---

Flux works with more of Vite: `base`, inline module scripts and module imports of HTML files.

- **Vite's `base`:** sites in a folder, like `base: "/docs/"` for a GitHub Pages project site, now work in development and builds. Page URLs in templates include the base: `{{ post.url }}` gives `/docs/blog/my-post`. Links you write yourself need the base too.
- **Inline module scripts** in pages can import from the page's folder in development (`import "./demo.js"`), as they could in builds.
- **Vite handles its own requests first.** Flux now runs after Vite's dev middlewares, so `import source from "./about.html?raw"` gives the file's source in development, as in builds. Vite and other plugins see the page's HTML file name, like `blog/post.html`, in development as in builds.
- **Drafts and templates aren't served as files** in development. `/_draft.html` and `/_layouts/base.html` gave their source; they now give 404, as in the build.

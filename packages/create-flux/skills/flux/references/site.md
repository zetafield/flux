# Flux

> Flux (`@terriblywise/flux`) turns Markdown and HTML into static pages. Vite handles the dev server, CSS, scripts, images and production builds.

**Getting started.** For a new site only, use `npm create @terriblywise/flux my-site -- --yes`, then `cd my-site` and `npm install`. In an existing site, check `package.json`, the Vite config and a representative page before editing. Follow the project's package manager and conventions.

**Configuration.** Use `flux()` from `@terriblywise/flux` in the Vite plugins array. Put Flux options inside `flux({ ... })` and Vite options such as `base` and `build.outDir` alongside `plugins`. Flux ships no browser runtime. Use HTML and CSS for the interface and add JavaScript modules for interactions that need them.

**Pages.** Work from the Vite root. Start with `index.md` or `index.html` for `/`. Use Markdown for prose and HTML for precise markup. Each URL needs one source file. To replace a Markdown homepage with HTML, move the content and keep only one index file.

- `about.md` becomes `/about`. `blog/index.md` becomes `/blog/`.
- `blog/2025-08-15-welcome.md` becomes `/blog/welcome`. A frontmatter date overrides the filename date.
- A leading underscore marks a file as a draft. Folders starting with `_` never produce pages. Keep non-page Markdown in such a folder or exclude it with `flux({ ignore: ["notes/**"] })`.

**Layouts.** Put fields such as `title` in YAML frontmatter and read them as `{{ page.title }}`. Flux reserves `url`, `inputPath` and `content`. Pages use `_layouts/base.liquid` when present. Insert the rendered body with `{{ content }}`. Use `layout: post` for `_layouts/post.liquid` or `layout: false` for a complete HTML document. Reuse `_components/header.liquid` with `{% include 'header' %}`. Liquid runs before Markdown and skips code spans and fenced code blocks.

**Data and lists.** Read `_data/site.json` as `data.site`. Each top-level folder creates a collection, newest first. A folder's own index is excluded from its collection. For example, list posts in `blog/index.md` with this loop.

```liquid
{% for post in collections.blog %}
  <a href="{{ post.url }}">{{ post.title | escape }}</a>
{% endfor %}
```

**Links and assets.** Use `%BASE_URL%about` for a hand-written link that also works under a subpath. Use `page.url` and `post.url` directly because they already include the base. Link stylesheets and module scripts from the layout so Vite processes them. Put files that need stable names in `public/` and reference them without the `public/` prefix.

**Verification.** Use the site's scripts. In a starter, run `npm run dev` while editing, then `npm run build` and `npm run preview`. Check the affected URLs, navigation and assets at the configured base. Edit the sources, since Vite replaces the output in `dist/` by default.

See [Core Concepts](https://flux.terriblywise.com/concepts) for template variables, plugin options and examples.

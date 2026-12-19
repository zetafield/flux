# @terriblywise/flux

The native web, powered by Vite.

Write Markdown and HTML. Flux turns them into pages; Vite does the rest.

## Quick Start

Create a new site:

```bash
npm create @terriblywise/flux
```

Or add Flux to a Vite project:

```bash
npm install --save-dev vite @terriblywise/flux
```

```js
// vite.config.js
import { flux } from "@terriblywise/flux";
import { defineConfig } from "vite";

export default defineConfig({
  plugins: [flux()],
});
```

Then run `vite`, `vite build` and `vite preview`.

## Options

| Option                | Default          | Description                                                                             |
| --------------------- | ---------------- | --------------------------------------------------------------------------------------- |
| `markdown.highlight`  | `false`          | Highlight code blocks with Shiki (install `shiki`)                                      |
| `markdown.themeLight` | `"github-light"` | Shiki theme for light mode                                                              |
| `markdown.themeDark`  | `"github-dark"`  | Shiki theme for dark mode                                                               |
| `markdown.theme`      |                  | One Shiki theme for both modes                                                          |
| `markdown.extensions` | `[]`             | [marked extensions](https://marked.js.org/using_advanced#extensions), such as footnotes |
| `drafts`              | `false`          | Include drafts (files that start with `_`)                                              |
| `ignore`              | `[]`             | More globs, relative to the Vite root, that are not pages                               |

Code highlighting needs [Shiki](https://shiki.style/): `npm install --save-dev shiki`. Sites without it stay smaller.

For feeds, sitemaps and other files made from your content, other plugins can read the site with `flux().api.getSite()`. See [Feeds, Sitemaps and Search](https://flux.terriblywise.com/recipes).

Upgrading from an earlier version? See [Upgrading](https://flux.terriblywise.com/upgrading).

## Documentation

For complete documentation, examples, and guides, visit:

**📖 [https://flux.terriblywise.com](https://flux.terriblywise.com)**

For coding agents, see the [Flux skill](https://github.com/terriblywise/flux/tree/main/packages/create-flux/skills/flux), [site guide and index](https://flux.terriblywise.com/llms.txt) and [full documentation](https://flux.terriblywise.com/llms-full.txt).

## Repository

**🐙 [GitHub Repository](https://github.com/terriblywise/flux)**

## License

MIT

---
title: Installation
---

Flux is a [Vite](https://vite.dev) plugin. Start a new site with the scaffold tool, or add Flux to a project yourself.

## Create a New Site

```bash
npm create @zetafield/flux
```

Or with other package managers:

```bash
pnpm create @zetafield/flux
yarn create @zetafield/flux
bun create @zetafield/flux
```

You'll be asked for:

- Project name
- Directory
- Description (optional)
- Template: Empty, Minimal or Blog

To skip the questions, pass a directory and `--yes`. Add `--template` to pick a template:

```bash
npm create @zetafield/flux my-site -- --yes
npm create @zetafield/flux my-blog -- --yes --template blog
```

## Templates

- **Empty**: `package.json`, `vite.config.js` and `.gitignore`. Build from scratch.
- **Minimal**: a homepage, an about page and a layout (default).
- **Blog**: a homepage, a blog with dated posts, layouts and code highlighting.

## Manual Setup

Flux needs three things: Vite, the plugin, and a page.

1. Install both packages:

   ```bash
   npm install --save-dev vite @zetafield/flux
   ```

2. Add the plugin in `vite.config.js`:

   ```js
   import { flux } from "@zetafield/flux";
   import { defineConfig } from "vite";

   export default defineConfig({
     plugins: [flux()],
   });
   ```

3. Add the scripts to `package.json`:

   ```json
   {
     "type": "module",
     "scripts": {
       "dev": "vite",
       "build": "vite build",
       "preview": "vite preview"
     }
   }
   ```

4. Write your first page, `index.md`:

   ```markdown
   ---
   title: Home
   ---

   # Hello
   ```

The same steps add Flux to an existing Vite project. Flux builds every page from your content, so remove `build.rolldownOptions.input` (`build.rollupOptions.input` in Vite 7) if your config sets it.

## Requirements

- Node.js 20.19 or higher
- Vite 7 or 8
- A package manager: npm, pnpm, yarn or bun

## Next Steps

1. Go to your project directory
2. Install dependencies with `npm install`
3. Run `npm run dev`

See [Quick Start](/quick-start) for a walkthrough. Upgrading from an earlier version? See [Upgrading](/upgrading).

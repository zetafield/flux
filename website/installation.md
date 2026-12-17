---
title: Installation
---

Flux is a [Vite](https://vite.dev) plugin. Start a new site with the scaffold tool, or add Flux to a project yourself.

## Create a New Site

```bash
npm create @terriblywise/flux
```

Or with other package managers:

```bash
pnpm create @terriblywise/flux
yarn create @terriblywise/flux
bun create @terriblywise/flux
```

You'll be asked for:

- Project name
- Directory
- Description (optional)
- Template: Empty, Minimal or Blog

To skip the questions, pass a directory and `--yes`. Add `--template` to pick a template:

```bash
npm create @terriblywise/flux my-site -- --yes
npm create @terriblywise/flux my-blog -- --yes --template blog
```

## Templates

- **Empty**: `package.json`, `vite.config.js` and `.gitignore`. Build from scratch.
- **Minimal**: a homepage, an about page and a layout (default).
- **Blog**: a homepage, a blog with dated posts, layouts and code highlighting.

## Manual Setup

Flux needs three things: Vite, the plugin, and a page.

1. Install both packages:

   ```bash
   npm install --save-dev vite @terriblywise/flux
   ```

2. Add the plugin in `vite.config.js`:

   ```js
   import { flux } from "@terriblywise/flux";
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

The same steps add Flux to an existing Vite project. Flux builds every page from your content, so remove `input` and `build.rolldownOptions.input` if your config sets them.

## Requirements

- Node.js 22.12 or higher
- Vite 8.4 or a later 8.x version
- A package manager: npm, pnpm, yarn or bun

## Next Steps

1. Go to your project directory
2. Install dependencies with `npm install`
3. Run `npm run dev`

See [Quick Start](/quick-start) for a walkthrough. Upgrading from an earlier version? See [Upgrading](/upgrading).

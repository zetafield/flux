# Plugin tests

`pnpm test:plugins` tests Flux with other Vite plugins. A plugin should work with a page Flux builds exactly as with a hand-written HTML file.

- `site/` is the test site: Markdown, HTML and Liquid pages, one of them in a folder.
- Each other folder is an integration. Its `site/` adds files and a `vite.config.js` to the test site, and its `check.mjs` checks the build, and optionally the dev server, at `/` and under `/docs/`.
- `package.json` lists the plugins. `package-lock.json` pins their versions for CI; the weekly Plugins (latest) workflow tests the newest versions the ranges allow.

Run one integration with `pnpm test:plugins --plugin tailwind`, and the newest versions with `--latest`. `KEEP=1` keeps the test sites.

To add an integration, add the plugin to `package.json`, run `npm install --package-lock-only` here, and add a folder with `site/vite.config.js` and `check.mjs`, then add it to `INTEGRATIONS` in `scripts/test-plugins.mjs`.

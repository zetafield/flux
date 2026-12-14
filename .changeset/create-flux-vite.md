---
"@zetafield/create-flux": minor
---

New sites use the Flux Vite plugin: a `vite.config.js` with `flux()`, `vite` in `devDependencies` and plain `vite` scripts.

- Add `--template` to choose a template without prompts.
- Fix images such as `favicon.png` being corrupted in new sites.
- Fix `.gitignore` missing from new sites.
- Fix project names with quotes breaking `_data/site.json`.
- Dates in the blog template use the `date` filter.

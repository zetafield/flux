---
name: flux
description: Build, edit and troubleshoot static websites using @terriblywise/flux, the Vite plugin for Markdown, HTML and Liquid. Use for Flux site setup, layouts, collections, routing and builds. Excludes Flux CD, image generation and Flux state management.
---

# Build a Flux website

Read the [site guide](references/site.md) for routing, templates, data and verification. Starters copy this guide to `AGENTS.md`. If the project has its own instructions, follow its local conventions.

## New site

Use the creation command in the guide with an empty target directory. The default starter has a shared layout and two pages. Append `--template blog` for dated posts and highlighting or `--template empty` to start without pages.

## Existing site

Inspect the installed Flux version, Vite root, layout and a representative page before editing. Keep the existing build scripts and plugins. For a plain Vite project, follow [manual setup](https://flux.terriblywise.com/installation#manual-setup). If you find `@zetafield/flux` or `flux.config.js`, check the [upgrade guide](https://flux.terriblywise.com/upgrading) before applying current conventions. Keep migrations separate unless requested.

## Check the result

Test a changed page and a page that shares its layout or collection. For a missing route, compare the source path, generated HTML file and configured Vite base. For a feed, sitemap or search index, use the [site API recipes](https://flux.terriblywise.com/recipes).

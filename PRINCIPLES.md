# Principles

These are the rules Flux is built by. When a design decision is unclear, check it against this page.

## Flux is a content layer for Vite, not another web framework

Flux turns content files into HTML pages and data. Vite treats those pages exactly like HTML files written by hand, and does everything else.

**If Vite or a Vite plugin can do it, Flux doesn't.**

| Flux owns                                      | Vite owns                            |
| ---------------------------------------------- | ------------------------------------ |
| Finding content files, turning paths into URLs | Dev server, live reload, preview     |
| Frontmatter, `_data/`, collections             | Bundling, asset hashing, CSS         |
| Markdown, Liquid templates, code highlighting  | Config, plugins, output folder       |
| Telling Vite which pages to build              | Images, fonts, environment variables |

Flux does not have:

- a client-side runtime: Flux ships no JavaScript to the browser
- components, islands or hydration
- its own asset or image pipeline
- its own plugin system: Flux is extended with Vite plugins

## HTML-first

Every page is a real HTML file. What Flux writes is HTML that a person can open, read and understand. JavaScript on a page is there because the author put it there.

## Content-ready

Markdown, layouts, collections and data work with no setup. A new site needs no Flux-specific configuration: add `flux()` to Vite and start writing content.

## Transparent

What you write is what ships.

- **No hidden steps.** Dev and build run through the same pipeline, so a page that works in dev works in production.
- **Errors are loud.** A broken config, a missing layout or an invalid data file stops with a clear message. Flux never falls back silently.
- **No magic output.** Flux adds nothing to a page that the author didn't write or ask for.

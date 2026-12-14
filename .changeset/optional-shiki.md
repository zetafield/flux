---
"@zetafield/flux": minor
---

Shiki is now an optional peer dependency, so sites that don't highlight code install about 20 MB less. See [Upgrading](https://flux.zetafield.com/upgrading).

**Breaking changes**

- To use `markdown.highlight`, install Shiki in your project: `npm install --save-dev shiki`. Without it, Flux stops and says how to install it.
- Shiki is updated from 1 to 4. In the light theme, italic, bold and underline now come as CSS variables (`--shiki-light-font-style` and so on) instead of inline styles. If your light theme uses them, add the CSS from the upgrading guide.

**Improvements**

- Liquid errors in pages give the line in the file. Frontmatter and code blocks no longer shift the line number, and in dev, Vite's error overlay points to the line.
- `marked` is updated from 12 to 18.

---
title: Deploy Your Site
---

A Flux site is static files, so it deploys anywhere that hosts them.

## Build Your Site

```bash
npm run build
```

This creates a `dist/` folder with your site. To change the folder, set [`build.outDir`](https://vite.dev/config/build-options#build-outdir) in `vite.config.js`.

## Test Before Deploying

```bash
npm run build
npm run preview
```

This serves the built site at `http://localhost:4173`, so you can check it before it goes live.

## Hosting Platforms

### Netlify

1. Push your code to GitHub or GitLab
2. Connect the repository to Netlify
3. Build command: `npm run build`
4. Publish directory: `dist`

### Vercel

1. Connect your repository
2. Vercel detects Vite and sets the build command and output directory
3. Every push deploys

### Cloudflare Pages

1. Connect your repository
2. Build command: `npm run build`
3. Output directory: `dist`

### GitHub Pages

Build and deploy with GitHub Actions:

```yaml
# .github/workflows/deploy.yml
name: Deploy

on:
  push:
    branches: [main]

permissions:
  contents: read
  pages: write
  id-token: write

jobs:
  deploy:
    runs-on: ubuntu-latest
    environment:
      name: github-pages
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: 24
      - run: npm ci
      - run: npm run build
      - uses: actions/upload-pages-artifact@v3
        with:
          path: dist
      - uses: actions/deploy-pages@v4
```

In the repository's settings, set the Pages source to **GitHub Actions**.

Unless you use a custom domain, a project's site lives in a folder, like `https://you.github.io/my-site/`. See [Sites in a Folder](#sites-in-a-folder).

### Your Own Server

Copy `dist/` to your server:

```bash
npm run build
rsync -av dist/ user@yourserver.com:/var/www/html/
```

## Page URLs

Each page is built to an HTML file: `about.md` becomes `about.html`, which your links reach as `/about`. Netlify, Vercel, Cloudflare Pages and GitHub Pages serve `about.html` at `/about` without any setup.

On your own server, tell the web server to try the `.html` file. For nginx:

```nginx
location / {
  try_files $uri $uri.html $uri/ =404;
}
```

## Sites in a Folder

When the site lives in a folder of its domain, like `/docs/`, set Vite's [`base`](https://vite.dev/config/shared-options.html#base):

```js
export default defineConfig({
  base: "/docs/",
  plugins: [flux()],
});
```

Vite adds the folder to your CSS, scripts and images, and serves the site at `/docs/` in development too. Flux adds it to page URLs: `{{ page.url }}` and `{{ post.url }}` give `/docs/blog/my-post`.

Vite doesn't change links you write yourself, such as `[About](/about)` in Markdown or `<a href="/about">` in a layout. Start them with `%BASE_URL%`, which Vite replaces with the folder in pages and layouts: `[About](%BASE_URL%about)` links to `/docs/about`, and to `/about` without a base. The starters' links are written this way. It works in `_data` too, once a layout outputs the URL into a page. Plugins that read `_data` or `content()` through [`getSite()`](/recipes) get the text as written, and replace it themselves, as the RSS recipe does.

## Custom Domains

1. Add the domain in your platform's settings
2. Point your DNS records to the platform
3. Turn on HTTPS (usually automatic)

## Troubleshooting

**A page returns 404 on your own server**: add the `.html` rule from [Page URLs](#page-urls).

**Missing styles or scripts**: run `npm run build` and `npm run preview` locally. Assets that work in development also work in the build, so a difference usually means the build ran with different files.

**The build fails**: Flux names the file that caused the error. Run `npm run build` locally to see the full message.

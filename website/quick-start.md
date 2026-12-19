---
title: Quick Start
---

This guide walks you through creating a blog with Flux. You'll have a working site in a few minutes.

## Create Your Project

```bash
npm create @terriblywise/flux
```

Flux asks a few questions. For this tutorial, choose:

- **Project name:** "My Awesome Blog"
- **Directory:** accept the suggested `./my-awesome-blog`
- **Description:** "My personal blog built with Flux"
- **Template:** **"Blog - Ready for blogging with post layouts"**

Go to your new project, install dependencies and start the development server:

```bash
cd my-awesome-blog
npm install
npm run dev
```

Open `http://localhost:5173` to see your blog. Edit any page, layout or data file and the browser reloads.

## Project Structure

```
.
├── index.md                        # Homepage
├── about.md                        # About page
├── blog.md                         # Blog listing
├── blog/                           # Blog posts
│   ├── 2025-08-15-welcome.md
│   └── 2025-08-20-demo-page.md
├── assets/
│   └── css/main.css                # Processed by Vite
├── public/                         # Copied as-is
│   ├── favicon.svg
│   └── favicon.png
├── _layouts/                       # Page layouts
│   ├── base.liquid
│   └── post.liquid
├── _components/
│   └── header.liquid               # Included with {% include 'header' %}
├── _data/
│   └── site.json                   # Available as data.site
├── AGENTS.md                       # Site guide for coding agents
├── vite.config.js                  # Vite, with the flux() plugin
└── package.json
```

## How Content Works

Each [content file](/concepts#file-based-routing) becomes a page, and its path becomes the URL:

```
.
├── index.md                      # /
├── about.md                      # /about
├── blog.md                       # /blog
└── blog/
    ├── _my-draft-post.md         # Draft (starts with "_"): not published
    ├── 2025-08-15-first-post.md  # /blog/first-post
    └── 2025-08-16-another.md     # /blog/another
```

Here's an example `about.md`:

```markdown
---
title: About
---

Welcome! This is our about page.

## Our Team

We're pretty awesome.
```

The part between the `---` lines is the **frontmatter**: data about the page, available in templates as `page.title` and so on. The rest is Markdown.

### Layouts

Pages use `_layouts/base.liquid` if it exists. To use another layout, add `layout: post` to the frontmatter. To use none, set `layout: false`.

### Dates

A filename that starts with a date, like `2025-08-15-my-post.md`, gives the page that date, and the date is left out of the URL. A `date` in the frontmatter overrides it. Show dates with the `date` filter:

```liquid
{{ page.date | date: '%B %d, %Y' }}
```

### Drafts

Start a filename with an underscore (`_my-draft.md`) to make it a draft. Drafts are left out unless you turn them on in `vite.config.js`:

```js
flux({ drafts: process.env.DRAFTS === "1" });
```

Then preview them with `DRAFTS=1 npm run dev`.

## Next Steps

- [Core Concepts](/concepts): templates, data, collections and assets
- [Deploy Your Site](/deploy): put your blog online

You now have a working blog with Flux. Start writing!

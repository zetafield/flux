// Time a production build of a generated site.
// Usage: node scripts/bench.mjs [pages...]   e.g. node scripts/bench.mjs 400 2000 10000
//
// Known limit (Vite 7.1 and 8.4): build time per page grows with the page
// count, because Vite's HTML plugin searches the whole bundle for each page's
// entry chunk in generateBundle (`Object.values(bundle).find(...)`). That's
// about 10s for 2,000 pages and 4 minutes for 10,000.

import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { build } from "vite";
import { flux } from "../src/next/index.mjs";

const sizes = process.argv.slice(2).map(Number);
if (sizes.length === 0) sizes.push(400, 2000);

for (const pages of sizes) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "flux-bench-"));
  try {
    await generate(root, pages);
    const start = performance.now();
    await build({ root, configFile: false, logLevel: "silent", plugins: [flux()] });
    const seconds = (performance.now() - start) / 1000;
    const perPage = ((seconds * 1000) / pages).toFixed(2);
    console.log(`${pages} pages: ${seconds.toFixed(2)}s (${perPage} ms/page)`);
  } finally {
    await fs.rm(root, { recursive: true, force: true });
  }
}

async function generate(root, pages) {
  const write = async (file, content) => {
    await fs.mkdir(path.dirname(path.join(root, file)), { recursive: true });
    await fs.writeFile(path.join(root, file), content);
  };

  await write("_data/site.json", JSON.stringify({ name: "Bench" }));
  await write("assets/css/main.css", "body { font-family: system-ui; }");
  await write("assets/js/main.js", "document.documentElement.dataset.js = '';");
  await write(
    "_layouts/base.liquid",
    `<!doctype html><html><head><title>{{ page.title }} - {{ data.site.name }}</title>
<link rel="stylesheet" href="/assets/css/main.css"><script type="module" src="/assets/js/main.js"></script>
</head><body>{% include 'nav' %}<main>{{ content }}</main></body></html>`,
  );
  await write(
    "_includes/nav.liquid",
    `<nav>{% for post in collections.posts limit: 5 %}<a href="{{ post.url }}">{{ post.title }}</a>{% endfor %}</nav>`,
  );
  await write(
    "index.md",
    `---\ntitle: Home\n---\n\n{%- for post in collections.posts %}\n- [{{ post.title }}]({{ post.url }})\n{%- endfor %}\n`,
  );

  for (let i = 1; i < pages; i++) {
    const day = String((i % 28) + 1).padStart(2, "0");
    await write(
      `posts/2025-01-${day}-post-${i}.md`,
      `---\ntitle: Post ${i}\n---\n\n## Post ${i}\n\nSome *text* with a [link](/) and \`code\`.\n\n- one\n- two\n`,
    );
  }
}

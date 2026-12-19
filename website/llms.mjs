import { readFile } from "node:fs/promises";
import path from "node:path";

const guide = new URL("../packages/create-flux/skills/flux/references/site.md", import.meta.url);

// Only include published pages in the documentation navigation. Read their
// Markdown so Liquid examples and code fences survive without HTML or highlighting.
async function documents(flux, root) {
  const { pages, data } = await flux.api.getSite();
  const { url, github } = data.site;
  const intro = (await readFile(guide, "utf8")).trimEnd();
  const index = [intro];
  const full = [intro];

  for (const { group, items } of data.nav) {
    const links = [];
    for (const item of items) {
      const page = pages.find((page) => page.url === item.url);
      if (!page) throw new Error(`Missing documentation page: ${item.url}`);
      const link = `[${item.title}](${new URL(page.url, url)})`;
      links.push(`- ${link}`);
      const source = await readFile(path.join(root, page.inputPath), "utf8");
      const body = source.replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n/, "").trim();
      full.push(`# ${link}\n\n${body}`);
    }
    index.push(`## ${group}\n\n${links.join("\n")}`);
  }

  index.push(
    `## Resources\n\n- [Full documentation](${url}/llms-full.txt)\n- [Flux skill](${github}/tree/main/packages/create-flux/skills/flux)`,
  );
  return {
    "llms.txt": index.join("\n\n") + "\n",
    "llms-full.txt": full.join("\n\n") + "\n",
  };
}

export function llms(flux) {
  return {
    name: "flux-docs-llms",
    async generateBundle() {
      const files = await documents(flux, this.environment.config.root);
      for (const [fileName, source] of Object.entries(files)) {
        this.emitFile({ type: "asset", fileName, source });
      }
    },
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        const pathname = req.url.split("?")[0];
        if (pathname !== "/llms.txt" && pathname !== "/llms-full.txt") return next();
        try {
          const files = await documents(flux, server.config.root);
          res.setHeader("Content-Type", "text/plain; charset=utf-8");
          res.end(files[pathname.slice(1)]);
        } catch (error) {
          next(error);
        }
      });
    },
  };
}

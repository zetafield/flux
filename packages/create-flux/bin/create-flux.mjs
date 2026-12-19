#!/usr/bin/env node
import { cac } from "cac";
import fse from "fs-extra";
import fs from "node:fs/promises";
import https from "node:https";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";
import pc from "picocolors";
import prompts from "prompts";

const require = createRequire(import.meta.url);
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const templatesDir = path.resolve(__dirname, "../templates");
const TEMPLATES = ["empty", "minimal", "blog"];

// Keep in step with the vite and shiki ranges in @terriblywise/flux's peerDependencies.
const VITE_VERSION = "^8.4.0";
const SHIKI_VERSION = "^4.0.0";

// Extra devDependencies by template. The blog template highlights code, which needs Shiki.
const TEMPLATE_DEV_DEPENDENCIES = {
  blog: { shiki: SHIKI_VERSION },
};

// Files that may contain {{PROJECT_NAME}} placeholders. Everything else,
// such as images, is copied byte for byte.
const TEXT_EXTENSIONS = new Set([".md", ".html", ".liquid", ".json", ".js", ".css", ".svg", ""]);

const cli = cac("create-flux");

cli.version(require("../package.json").version);

// Detect package manager from user agent or process
function detectPackageManager() {
  const userAgent = process.env.npm_config_user_agent || "";

  // Debug: uncomment to see user agent in development
  // console.log(`DEBUG: User agent: "${userAgent}"`);

  if (userAgent.includes("pnpm")) return "pnpm";
  if (userAgent.includes("yarn")) return "yarn";
  if (userAgent.includes("bun")) return "bun";
  if (userAgent.includes("npm")) return "npm";

  // Fallback: default to npm when user agent is not set or unrecognized
  return "npm";
}

async function writeJson(file, obj) {
  await fse.ensureDir(path.dirname(file));
  await fs.writeFile(file, `${JSON.stringify(obj, null, 2)}\n`, "utf8");
}

function toKebabCase(str) {
  return str
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "");
}

async function scaffold(targetDir, options) {
  const dir = path.resolve(process.cwd(), targetDir);
  const packageManager = detectPackageManager();
  await fse.ensureDir(dir);

  console.log(pc.cyan(`• Creating project structure...`));

  // Generate template-based content
  console.log(pc.cyan(`• Creating ${options.template} template...`));
  await createTemplateContent(dir, options);

  console.log(pc.green(`✓ Project created at ${dir}`));
  console.log();
  console.log("Next steps:");
  console.log(pc.cyan(`  cd ${path.basename(dir)}`));

  // Use detected package manager for suggestions
  if (packageManager === "yarn") {
    console.log(pc.cyan("  yarn install"));
    console.log(pc.cyan("  yarn dev"));
  } else if (packageManager === "bun") {
    console.log(pc.cyan("  bun install"));
    console.log(pc.cyan("  bun run dev"));
  } else if (packageManager === "pnpm") {
    console.log(pc.cyan("  pnpm install"));
    console.log(pc.cyan("  pnpm dev"));
  } else {
    // npm or fallback
    console.log(pc.cyan("  npm install"));
    console.log(pc.cyan("  npm run dev"));
  }
}

/** The nearest pnpm workspace above dir, and its package folder patterns. */
async function findWorkspace(startDir) {
  let dir = path.dirname(startDir);
  while (true) {
    const file = path.join(dir, "pnpm-workspace.yaml");
    if (await fse.pathExists(file)) {
      return { root: dir, patterns: workspacePatterns(await fse.readFile(file, "utf8")) };
    }
    const parent = path.dirname(dir);
    if (parent === dir) return null;
    dir = parent;
  }
}

/** The entries of the packages: list in pnpm-workspace.yaml. */
function workspacePatterns(yaml) {
  const patterns = [];
  let inPackages = false;
  for (const line of yaml.split(/\r?\n/)) {
    if (/^packages:\s*$/.test(line)) {
      inPackages = true;
    } else if (inPackages && /^\s+-\s/.test(line)) {
      const pattern = line
        .replace(/^\s+-\s+/, "")
        .replace(/\s+#.*$/, "")
        .trim()
        .replace(/^(["'])(.*)\1$/, "$2");
      if (!pattern.startsWith("!")) patterns.push(pattern);
    } else if (/^\S/.test(line)) {
      inPackages = false;
    }
  }
  return patterns;
}

/** Folders matching a workspace pattern: "packages/*", "apps/**" or "website". */
async function expandPattern(root, pattern) {
  let dirs = [root];
  for (const segment of pattern.replace(/\/+$/, "").split("/")) {
    const next = [];
    for (const dir of dirs) {
      if (segment === "**") next.push(dir, ...(await subfolders(dir, true)));
      else if (segment.includes("*")) {
        const re = new RegExp(`^${segment.split("*").map(escapeRegExp).join("[^/]*")}$`);
        next.push(...(await subfolders(dir, false)).filter((sub) => re.test(path.basename(sub))));
      } else next.push(path.join(dir, segment));
    }
    dirs = next;
  }
  return dirs;
}

async function subfolders(dir, recursive) {
  let entries;
  try {
    entries = await fse.readdir(dir, { withFileTypes: true });
  } catch {
    return [];
  }
  const found = [];
  for (const entry of entries) {
    if (!entry.isDirectory() || entry.name === "node_modules" || entry.name.startsWith(".")) {
      continue;
    }
    const sub = path.join(dir, entry.name);
    found.push(sub);
    if (recursive) found.push(...(await subfolders(sub, true)));
  }
  return found;
}

function escapeRegExp(s) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

async function workspaceHasPackage(startDir, name) {
  const workspace = await findWorkspace(startDir);
  if (!workspace) return false;
  for (const pattern of workspace.patterns) {
    for (const dir of await expandPattern(workspace.root, pattern)) {
      try {
        const pkg = JSON.parse(await fse.readFile(path.join(dir, "package.json"), "utf8"));
        if (pkg.name === name) return true;
      } catch {
        // Not a package
      }
    }
  }
  return false;
}

async function createTemplateContent(dir, options) {
  const { template } = options;
  const name = path.basename(dir);

  // Common package.json creation
  async function createPackageJson() {
    // workspace:* only works in a workspace that has Flux in it, like Flux's own repo.
    const fluxVersion = (await workspaceHasPackage(dir, "@terriblywise/flux"))
      ? "workspace:*"
      : await resolveLatestVersion("@terriblywise/flux");

    const pkg = {
      name: options.packageName || toKebabCase(name),
      description: options.description || "A static site built with Flux",
      private: true,
      type: "module",
      scripts: {
        dev: "vite",
        build: "vite build",
        preview: "vite preview",
      },
      devDependencies: {
        "@terriblywise/flux": fluxVersion,
        ...TEMPLATE_DEV_DEPENDENCIES[template],
        vite: VITE_VERSION,
      },
    };
    await writeJson(path.join(dir, "package.json"), pkg);
  }

  async function resolveLatestVersion(pkgName) {
    try {
      const encoded = pkgName.replace("/", "%2F");
      const url = `https://registry.npmjs.org/${encoded}/latest`;
      const data = await fetchJson(url);
      if (data && typeof data.version === "string") {
        return `^${data.version}`;
      }
    } catch {
      // ignore and fall back
    }
    // Fallback ensures install grabs latest tag when version lookup fails
    return "latest";
  }

  function fetchJson(url) {
    return new Promise((resolve, reject) => {
      https
        .get(url, (res) => {
          if (res.statusCode && res.statusCode >= 400) {
            res.resume();
            reject(new Error(`HTTP ${res.statusCode} for ${url}`));
            return;
          }
          let raw = "";
          res.setEncoding("utf8");
          res.on("data", (chunk) => {
            raw += chunk;
          });
          res.on("end", () => {
            try {
              const json = JSON.parse(raw);
              resolve(json);
            } catch (e) {
              reject(e);
            }
          });
        })
        .on("error", reject);
    });
  }

  // Replace placeholders in file content. In JSON files, values are escaped
  // so a name like My "Best" Site still gives valid JSON.
  function replacePlaceholders(content, replacements, file) {
    const isJson = path.extname(file) === ".json";
    let result = content;
    for (const [placeholder, value] of Object.entries(replacements)) {
      const text = isJson ? JSON.stringify(value).slice(1, -1) : value;
      result = result.replaceAll(placeholder, () => text);
    }
    return result;
  }

  // Copy template files and process placeholders
  async function copyTemplate(templateName) {
    const templatePath = path.join(templatesDir, templateName);
    const replacements = {
      "{{PROJECT_NAME}}": options.projectName || name,
      "{{PROJECT_DESCRIPTION}}": options.description || "A static site built with Flux",
    };

    // Copy all files from template directory
    const copyWithPlaceholders = async (src, dest) => {
      const stat = await fs.stat(src);

      if (stat.isDirectory()) {
        await fse.ensureDir(dest);
        const entries = await fs.readdir(src);
        for (const entry of entries) {
          await copyWithPlaceholders(path.join(src, entry), path.join(dest, entry));
        }
      } else {
        // npm leaves .gitignore out of published packages, so templates ship _gitignore.
        const target =
          path.basename(dest) === "_gitignore" ? path.join(path.dirname(dest), ".gitignore") : dest;

        if (TEXT_EXTENSIONS.has(path.extname(src))) {
          const content = await fs.readFile(src, "utf8");
          await fs.writeFile(target, replacePlaceholders(content, replacements, src), "utf8");
        } else {
          await fs.copyFile(src, target);
        }
      }
    };

    await copyWithPlaceholders(templatePath, dir);
  }

  await copyTemplate(template);
  await fs.copyFile(
    path.join(__dirname, "../skills/flux/references/site.md"),
    path.join(dir, "AGENTS.md"),
  );
  await createPackageJson();
}

cli
  .command("[dir]", "Create a new Flux site")
  .option("-y, --yes", "Skip prompts and use defaults", { default: false })
  .option("-t, --template <name>", `Starter template: ${TEMPLATES.join(", ")}`)
  .action(async (dir, flags) => {
    console.log(pc.blue("* Welcome to Flux! Let's create your static site."));
    console.log();

    if (flags.template !== undefined && !TEMPLATES.includes(flags.template)) {
      console.log(pc.red(`! Unknown template "${flags.template}".`));
      console.log(pc.yellow(`  Choose one of: ${TEMPLATES.join(", ")}`));
      process.exit(1);
    }

    if (flags.yes) {
      // Use defaults for --yes flag
      const target = dir || "my-flux-site";
      const targetPath = path.resolve(process.cwd(), target);

      // Check if directory exists and is not empty
      if (await fse.pathExists(targetPath)) {
        try {
          const items = await fs.readdir(targetPath);
          if (items.length > 0) {
            console.log(pc.red(`! Directory "${target}" is not empty.`));
            console.log(pc.yellow("  Please choose an empty directory or remove existing files."));
            process.exit(1);
          }
        } catch (_) {
          console.log(pc.red(`! Cannot access directory "${target}".`));
          console.log(pc.yellow("  Please check permissions."));
          process.exit(1);
        }
      }

      // Without prompts, the folder names the project: my-blog stays my-blog.
      const projectName = dir ? path.basename(targetPath) : "My Flux Site";
      await scaffold(target, {
        projectName,
        packageName: toKebabCase(projectName),
        description: "A static site built with Flux",
        template: flags.template ?? "minimal",
      });
      return;
    }

    const response = await prompts([
      {
        type: "text",
        name: "projectName",
        message: "Project name:",
        initial: "My Flux Site",
        validate: (value) => (value.trim() ? true : "Project name is required"),
      },
      {
        type: "text",
        name: "targetDir",
        message: "Where should we create your project?",
        initial: (prev) => `./${toKebabCase(prev)}`,
        validate: (value) => (value.trim() ? true : "Directory is required"),
      },
      {
        type: "text",
        name: "description",
        message: "Description (optional):",
        initial: "A static site built with Flux",
      },
      {
        type: flags.template ? null : "select",
        name: "template",
        message: "Choose a starter template:",
        choices: [
          {
            title: "Empty - Start without pages or layouts",
            value: "empty",
          },
          { title: "Minimal - Homepage with basic layout", value: "minimal" },
          {
            title: "Blog - Ready for blogging with post layouts",
            value: "blog",
          },
        ],
        initial: 1, // Default to Minimal
      },
    ]);

    // Handle user cancellation
    if (!response.projectName || !response.targetDir) {
      console.log(pc.yellow("! Setup cancelled"));
      process.exit(1);
    }

    // Check if directory exists and is not empty before scaffolding
    const targetPath = path.resolve(process.cwd(), response.targetDir.trim());
    if (await fse.pathExists(targetPath)) {
      try {
        const items = await fs.readdir(targetPath);
        if (items.length > 0) {
          console.log(pc.red(`! Directory "${response.targetDir.trim()}" is not empty.`));
          console.log(pc.yellow("  Please run the command again with an empty directory."));
          process.exit(1);
        }
      } catch (_) {
        console.log(pc.red(`! Cannot access directory "${response.targetDir.trim()}".`));
        console.log(pc.yellow("  Please check permissions and try again."));
        process.exit(1);
      }
    }

    await scaffold(response.targetDir.trim(), {
      projectName: response.projectName.trim(),
      packageName: toKebabCase(response.projectName.trim()),
      description: response.description?.trim() || "A static site built with Flux",
      template: flags.template ?? response.template,
    });
  });

cli
  .help((sections) => {
    sections.push({
      title: "Examples",
      body: [
        "  $ npm create @terriblywise/flux",
        "  $ npm create @terriblywise/flux my-site -- --yes",
        "  $ npm create @terriblywise/flux my-blog -- --yes --template blog",
        "  $ pnpm create @terriblywise/flux",
      ].join("\n"),
    });
    sections.push({
      title: "Templates",
      body: [
        "  empty    Start without pages or layouts",
        "  minimal  Homepage with basic layout (default)",
        "  blog     Ready for blogging with post layouts",
      ].join("\n"),
    });
  })
  .parse();

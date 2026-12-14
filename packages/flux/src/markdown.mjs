import { Marked, Renderer } from "marked";
import { FluxError } from "./errors.mjs";

/**
 * Markdown with Liquid. Liquid runs first, so loops and includes can produce
 * Markdown, but code blocks and inline code are hidden from it: code is
 * always shown exactly as written.
 */
export function createMarkdown({
  highlight = false,
  themeLight,
  themeDark,
  theme,
  extensions = [],
  warn,
} = {}) {
  // Async, so loading Shiki languages can happen while the page is parsed.
  const marked = new Marked({ async: true });

  // Headings get GitHub-style ids, so links like #page-urls work. Ids are
  // unique per page: the second "Intro" is "intro-1".
  marked.use({
    hooks: {
      processAllTokens(tokens) {
        const seen = new Map();
        marked.walkTokens(tokens, (token) => {
          if (token.type === "heading") {
            token.id = uniqueSlug(slugify(plainText(token.tokens)), seen);
          }
        });
        return tokens;
      },
    },
    renderer: {
      heading({ tokens, depth, id }) {
        if (id === undefined) return false;
        return `<h${depth} id="${id}">${this.parser.parseInline(tokens)}</h${depth}>\n`;
      },
    },
  });

  const highlighter = highlight
    ? createHighlighter({
        light: themeLight || theme || "github-light",
        dark: themeDark || theme || "github-dark",
        warn,
      })
    : null;

  if (highlighter) {
    marked.use({
      walkTokens(token) {
        if (token.type === "code") return highlighter.load(languageOf(token.lang));
      },
    });
  }

  // Code is shown as written: Vite's HTML env replacement (%BASE_URL%,
  // %MODE%, %VITE_*%) must not change it, so % is written as &#37;.
  const plainRenderer = new Renderer();
  marked.use({
    renderer: {
      code(token) {
        const html = highlighter
          ? highlighter.toHtml(token.text, languageOf(token.lang))
          : plainRenderer.code(token);
        return keepPercent(html);
      },
      codespan(token) {
        return keepPercent(plainRenderer.codespan(token));
      },
    },
  });

  // The site's own marked extensions come last, so they can replace any of the above.
  if (!Array.isArray(extensions)) {
    throw new FluxError("markdown.extensions must be an array of marked extensions");
  }
  if (extensions.length > 0) marked.use(...extensions);

  let queue = Promise.resolve();

  return {
    /** Settles once Shiki is loaded, or rejects if it can't be. */
    ready: highlighter ? highlighter.ready : Promise.resolve(),

    /**
     * @param {string} source Markdown, before Liquid
     * @param {(source: string) => Promise<string>} renderLiquid
     */
    async render(source, renderLiquid) {
      const { masked, restore } = protectCode(source);
      const markdown = restore(await renderLiquid(masked));
      // One page at a time: marked extensions may keep state from lexing to
      // rendering, and pages are built in parallel. Liquid still runs in parallel.
      const html = queue.then(() => marked.parse(markdown));
      queue = html.catch(() => {});
      return html;
    },
  };
}

/** The text a reader sees in a heading: no markup, no HTML tags. */
function plainText(tokens) {
  let text = "";
  for (const token of tokens) {
    if (token.type === "html") continue;
    text += token.tokens ? plainText(token.tokens) : decodeEntities(token.text ?? "");
  }
  return text;
}

const NAMED_ENTITIES = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };

function decodeEntities(text) {
  return text.replace(/&(#x[\da-f]+|#\d+|\w+);/gi, (entity, name) => {
    if (name[0] === "#") {
      const code =
        name[1] === "x" || name[1] === "X" ? parseInt(name.slice(2), 16) : Number(name.slice(1));
      return String.fromCodePoint(code);
    }
    return NAMED_ENTITIES[name.toLowerCase()] ?? "";
  });
}

/** GitHub's heading ids: lowercase, punctuation removed, spaces to hyphens. */
function slugify(text) {
  return text
    .trim()
    .toLowerCase()
    .replace(/[^\p{L}\p{M}\p{N}\p{Pc}\- ]/gu, "")
    .replace(/ /g, "-");
}

function uniqueSlug(slug, seen) {
  let result = slug;
  while (seen.has(result)) {
    const count = seen.get(slug) + 1;
    seen.set(slug, count);
    result = `${slug}-${count}`;
  }
  seen.set(result, 0);
  return result;
}

function keepPercent(html) {
  return html.replaceAll("%", "&#37;");
}

function languageOf(infostring) {
  return (infostring || "").trim().split(/\s+/)[0] || "text";
}

// Finds code to hide from Liquid. Plain Markdown, without the site's
// extensions: some keep state from lexing to rendering, so lexing twice
// with them would break.
const plain = new Marked();

/**
 * Replace every code block and inline code span with a placeholder that
 * Liquid leaves alone. The Markdown lexer finds the code, so every fence
 * style (```, ~~~, longer fences, indented code) is covered.
 */
function protectCode(source) {
  const ranges = [];
  let cursor = 0;

  plain.walkTokens(plain.lexer(source), (token) => {
    if (token.type !== "code" && token.type !== "codespan") return;
    const range = locate(source, token.raw, cursor);
    if (range) {
      ranges.push(range);
      cursor = range[1];
    } else if (/\{\{|\{%/.test(token.raw)) {
      // Should not happen, but if it does, say so instead of running Liquid on code.
      const line = source.slice(0, cursor).split("\n").length;
      throw new FluxError(
        `Could not protect a code sample near line ${line} from Liquid. Wrap it in {% raw %}...{% endraw %}.`,
      );
    }
  });

  if (ranges.length === 0) return { masked: source, restore: (s) => s };

  const code = [];
  let masked = "";
  let last = 0;
  for (const [start, end] of ranges) {
    const text = source.slice(start, end);
    masked += source.slice(last, start) + placeholder(code.length, text);
    code.push(text);
    last = end;
  }
  masked += source.slice(last);

  const pattern = /\u0000flux-code-(\d+)\n*\u0000/g;
  return { masked, restore: (s) => s.replace(pattern, (_, i) => code[Number(i)]) };
}

/** As many lines as the code it stands for, so Liquid's line numbers stay right. */
function placeholder(index, text) {
  const newlines = text.split("\n").length - 1;
  return `\u0000flux-code-${index}${"\n".repeat(newlines)}\u0000`;
}

/**
 * Find a token's source text. Code nested in lists and blockquotes loses its
 * indentation and `>` markers in token.raw, so fall back to a match that
 * allows them at the start of each line.
 */
function locate(source, raw, from) {
  const exact = source.indexOf(raw, from);
  if (exact !== -1) return [exact, exact + raw.length];

  const lines = raw.replace(/\n$/, "").split("\n").map(escapeRegExp);
  const re = new RegExp(lines.join("\\n[ \\t>]*"), "g");
  re.lastIndex = from;
  const match = re.exec(source);
  return match ? [match.index, match.index + match[0].length] : null;
}

function escapeRegExp(s) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

// One Shiki instance per pair of themes, shared by every page.
const highlighters = new Map();

function createHighlighter({ light, dark, warn = console.warn }) {
  const key = `${light}\n${dark}`;
  if (highlighters.has(key)) return highlighters.get(key);

  let shiki;
  const loading = new Map();
  const ready = importShiki().then(async (mod) => {
    shiki = await mod.createHighlighter({ themes: [light, dark], langs: [] });
    return mod;
  });
  // Failures aren't kept: after installing Shiki, the next load tries again.
  ready.catch(() => highlighters.delete(key));

  const highlighter = {
    ready,
    /** Loads a language once, however many code blocks use it. */
    load(lang) {
      if (lang === "text") return;
      if (!loading.has(lang)) {
        loading.set(
          lang,
          ready.then(({ bundledLanguages }) => {
            if (lang in bundledLanguages) return shiki.loadLanguage(lang);
            warn(`Flux: no syntax highlighting for unknown language "${lang}"`);
          }),
        );
      }
      return loading.get(lang);
    },
    toHtml(code, lang) {
      const known = lang !== "text" && shiki.getLoadedLanguages().includes(lang);
      return shiki.codeToHtml(code, {
        lang: known ? lang : "text",
        themes: { light, dark },
      });
    },
  };

  highlighters.set(key, highlighter);
  return highlighter;
}

/** Shiki is an optional peer dependency, only needed with markdown.highlight. */
async function importShiki() {
  try {
    return await import("shiki");
  } catch (error) {
    if (error?.code === "ERR_MODULE_NOT_FOUND" && error.message.includes("'shiki'")) {
      throw new FluxError(
        "Code highlighting (markdown.highlight) needs Shiki. Install it: npm install --save-dev shiki",
        { cause: error },
      );
    }
    throw error;
  }
}

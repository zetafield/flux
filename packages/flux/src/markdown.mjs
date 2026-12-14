import { Marked } from "marked";
import { FluxError } from "./errors.mjs";

/**
 * Markdown with Liquid. Liquid runs first, so loops and includes can produce
 * Markdown, but code blocks and inline code are hidden from it: code is
 * always shown exactly as written.
 */
export function createMarkdown({ highlight = false, themeLight, themeDark, theme, warn } = {}) {
  const marked = new Marked();
  const highlighter = highlight
    ? createHighlighter({
        light: themeLight || theme || "github-light",
        dark: themeDark || theme || "github-dark",
        warn,
      })
    : null;

  if (highlighter) {
    marked.use({
      renderer: {
        code({ text, lang }) {
          return highlighter.toHtml(text, languageOf(lang));
        },
      },
    });
  }

  return {
    /** Settles once Shiki is loaded, or rejects if it can't be. */
    ready: highlighter ? highlighter.ready : Promise.resolve(),

    /**
     * @param {string} source Markdown, before Liquid
     * @param {(source: string) => Promise<string>} renderLiquid
     */
    async render(source, renderLiquid) {
      const { masked, restore } = protectCode(marked, source);
      const markdown = restore(await renderLiquid(masked));

      const tokens = marked.lexer(markdown);
      if (highlighter) {
        const languages = new Set();
        marked.walkTokens(tokens, (token) => {
          if (token.type === "code") languages.add(languageOf(token.lang));
        });
        await highlighter.load(languages);
      }
      return marked.parser(tokens);
    },
  };
}

function languageOf(infostring) {
  return (infostring || "").trim().split(/\s+/)[0] || "text";
}

/**
 * Replace every code block and inline code span with a placeholder that
 * Liquid leaves alone. The Markdown lexer finds the code, so every fence
 * style (```, ~~~, longer fences, indented code) is covered.
 */
function protectCode(marked, source) {
  const ranges = [];
  let cursor = 0;

  marked.walkTokens(marked.lexer(source), (token) => {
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
  const unknown = new Set();
  const ready = importShiki().then(async (mod) => {
    shiki = await mod.createHighlighter({ themes: [light, dark], langs: [] });
    return mod;
  });
  // Failures aren't kept: after installing Shiki, the next load tries again.
  ready.catch(() => highlighters.delete(key));

  const highlighter = {
    ready,
    async load(languages) {
      const { bundledLanguages } = await ready;
      const loaded = new Set(shiki.getLoadedLanguages());
      for (const lang of languages) {
        if (lang === "text" || loaded.has(lang) || unknown.has(lang)) continue;
        if (lang in bundledLanguages) {
          await shiki.loadLanguage(lang);
        } else {
          unknown.add(lang);
          warn(`Flux: no syntax highlighting for unknown language "${lang}"`);
        }
      }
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

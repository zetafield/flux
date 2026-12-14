import type { MarkedExtension } from "marked";
import type { Plugin } from "vite";

export interface FluxMarkdownOptions {
  /** Highlight code blocks with Shiki. Default: false */
  highlight?: boolean;
  /** Shiki theme for both color schemes */
  theme?: string;
  /** Shiki theme for light mode. Default: "github-light" */
  themeLight?: string;
  /** Shiki theme for dark mode. Default: "github-dark" */
  themeDark?: string;
  /** marked extensions, such as footnotes or admonitions. Applied last. */
  extensions?: MarkedExtension[];
}

export interface FluxOptions {
  markdown?: FluxMarkdownOptions;
  /** Include drafts (files starting with _). Default: false */
  drafts?: boolean;
  /** Extra globs, relative to the Vite root, that are not content. */
  ignore?: string[];
}

/**
 * A page, as templates see it (page, post): its frontmatter, plus url, date and
 * inputPath. Read-only.
 */
export interface FluxPage {
  /** Its URL, with Vite's base: "/blog/my-post" */
  readonly url: string;
  /** Its date, from the frontmatter or the filename */
  readonly date?: Date;
  /** Its file, relative to the Vite root: "blog/2025-08-15-my-post.md" */
  readonly inputPath: string;
  readonly title?: string;
  /** Its frontmatter */
  readonly [key: string]: unknown;
  /** Its content as HTML, without the layout. Rendered once, when first called. */
  content(): Promise<string>;
}

/** The site as Flux sees it. Read-only. */
export interface FluxSite {
  /** Every page, in file order */
  readonly pages: readonly FluxPage[];
  /** all, root and one per top folder, newest first, as in templates */
  readonly collections: Readonly<Record<string, readonly FluxPage[]>>;
  /** The files in _data, as in templates */
  readonly data: Readonly<Record<string, unknown>>;
}

export interface FluxApi {
  /**
   * The site the current build or dev server uses, without scanning again.
   * Call it in a plugin hook, such as generateBundle.
   */
  getSite(): Promise<FluxSite>;
}

export interface FluxPlugin extends Plugin {
  api: FluxApi;
}

/** Flux: a content layer for Vite. */
export function flux(options?: FluxOptions): FluxPlugin;

export class FluxError extends Error {
  file?: string;
}

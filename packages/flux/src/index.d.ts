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

/** Flux: a content layer for Vite. */
export function flux(options?: FluxOptions): Plugin;

export class FluxError extends Error {
  file?: string;
}

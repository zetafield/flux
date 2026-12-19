import { flux } from "@terriblywise/flux";
import { defineConfig } from "vite";
import { llms } from "./llms.mjs";

const site = flux({
  markdown: {
    highlight: true,
    themeLight: "light-plus",
    themeDark: "tokyo-night",
  },
});

export default defineConfig({
  plugins: [site, llms(site)],
  css: {
    transformer: "lightningcss",
  },
  build: {
    // Where the deployed site is built from.
    outDir: "_site",
    minify: false,
  },
  server: { port: 3589 },
  preview: { port: 4589 },
});

import { flux } from "@zetafield/flux/next";
import { defineConfig } from "vite";

export default defineConfig({
  plugins: [
    flux({
      markdown: {
        highlight: true,
        themeLight: "light-plus",
        themeDark: "tokyo-night",
      },
    }),
  ],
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

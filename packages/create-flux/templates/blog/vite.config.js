import { flux } from "@terriblywise/flux";
import { defineConfig } from "vite";

export default defineConfig({
  plugins: [
    flux({
      markdown: { highlight: true },
    }),
  ],
});

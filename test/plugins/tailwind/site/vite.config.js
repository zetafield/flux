import tailwindcss from "@tailwindcss/vite";
import { flux } from "@zetafield/flux";
import { defineConfig } from "vite";

export default defineConfig({
  plugins: [flux(), tailwindcss()],
});

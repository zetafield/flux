import { flux } from "@zetafield/flux";
import { defineConfig } from "vite";
import { imagetools } from "vite-imagetools";

export default defineConfig({
  plugins: [flux(), imagetools()],
});

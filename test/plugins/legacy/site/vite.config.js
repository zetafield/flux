import { flux } from "@terriblywise/flux";
import legacy from "@vitejs/plugin-legacy";
import { defineConfig } from "vite";

export default defineConfig({
  plugins: [flux(), legacy()],
});

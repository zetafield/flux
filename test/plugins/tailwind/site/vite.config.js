import tailwindcss from "@tailwindcss/vite";
import { flux } from "@terriblywise/flux";
import { defineConfig } from "vite";

export default defineConfig({
  plugins: [flux(), tailwindcss()],
});

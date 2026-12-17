import { flux } from "@terriblywise/flux";
import { defineConfig } from "vite";
import { VitePWA } from "vite-plugin-pwa";

export default defineConfig({
  plugins: [
    flux(),
    VitePWA({
      // Pages are separate HTML files, not a single-page app.
      workbox: { navigateFallback: null },
      manifest: { name: "Flux PWA test", short_name: "Flux" },
    }),
  ],
});

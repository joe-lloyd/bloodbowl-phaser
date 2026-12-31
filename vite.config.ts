import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { fileURLToPath } from "node:url";
import { missingArt } from "./scripts/missing-art.ts";
import { offlineManifest } from "./scripts/offline-manifest.ts";
import { rustWeb } from "./scripts/rust-web.ts";
import { standLayers } from "./scripts/stand-layers.ts";

export const BROWSER_TARGETS = ["es2020", "edge88", "firefox78", "chrome87", "safari14"];

export default defineConfig({
  plugins: [rustWeb(), react(), standLayers(), offlineManifest(), missingArt()],
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("src", import.meta.url)),
    },
  },
  server: {
    port: 3000,

    open: !process.env["E2E"] && !process.env["CI"],
    headers: {
      "Cross-Origin-Opener-Policy": "same-origin-allow-popups",
    },
  },
  build: {
    target: BROWSER_TARGETS,
    rolldownOptions: {
      output: {
        // The offline shell precaches top-level assets. Keep the lab available
        // on first use and in full offline copies, outside a normal match install.
        chunkFileNames: (chunk) => chunk.name === "RustLab"
          ? "assets/lab/[name]-[hash].js"
          : "assets/[name]-[hash].js",
        codeSplitting: {
          groups: [
            { name: "react", test: /[\\/]node_modules[\\/](react|react-dom|scheduler)[\\/]/ },
          ],
        },
      },
    },
  },
});

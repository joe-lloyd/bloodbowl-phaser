import path from "node:path";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";
import { BROWSER_TARGETS } from "../../../vite.config.ts";

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, "../../..");

export const COACH_DEVICE_OUT = path.join(repo, "dist-coach-device");

export default defineConfig({
  root: here,
  base: "./",
  publicDir: false,
  resolve: { alias: { "@": path.join(repo, "src") } },
  build: {
    target: BROWSER_TARGETS,
    outDir: COACH_DEVICE_OUT,
    emptyOutDir: true,
    chunkSizeWarningLimit: 6000,
  },
});

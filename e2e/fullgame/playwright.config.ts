import { defineConfig } from "@playwright/test";
import { localVite, outputDir } from "../support/localVite";

const PORT = Number(process.env["FULLGAME_PORT"] ?? 5199);
const vite = localVite(PORT, process.env["PW_CHROMIUM"]);

export default defineConfig({
  ...vite.config,
  testDir: ".",
  timeout: 60 * 60_000,
  outputDir: outputDir(process.env["PW_OUT"], "e2e-results/fullgame"),
  use: {
    ...vite.use,
    actionTimeout: 4000,
    screenshot: "only-on-failure",
    contextOptions: { reducedMotion: (process.env["PAD_MOTION"] ? "no-preference" : "reduce") as "reduce" | "no-preference" },

    viewport: (() => {
      const [width, height] = (process.env["FULLGAME_VIEWPORT"] ?? "1440x900")
        .split("x")
        .map(Number);
      return { width: Number(width), height: Number(height) };
    })(),

  },
});

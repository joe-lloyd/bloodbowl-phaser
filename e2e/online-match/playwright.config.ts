import { defineConfig } from "@playwright/test";
import { outputDir } from "../support/localVite";

export default defineConfig({
  testDir: ".",
  testMatch: /.*\.e2e\.ts/,
  timeout: 3 * 60 * 60 * 1000,
  outputDir: outputDir(process.env["PW_OUT"], "e2e-results/online-match-pw"),
  reporter: [["list"]],
  use: { actionTimeout: 4000 },
});

// @ts-nocheck
import { defineConfig } from "@playwright/test";
import base from "../../playwright.config";
const project = base.projects.find((p) => p.name === "browser-gameplay");
export default defineConfig({
  ...base,
  testDir: ".",
  testMatch: "*.e2e.ts",
  timeout: 100 * 60_000,
  workers: 1,
  retries: 0,
  reporter: [["list"]],
  outputDir: "../../e2e-results/film",
  webServer: [base.webServer].flat().map((server) => ({ ...server, cwd: process.cwd() })),
  projects: [{ ...project, name: "film", testDir: ".", timeout: 100 * 60_000, use: { ...project.use, viewport: { width: 1600, height: 675 }, deviceScaleFactor: 1.2, contextOptions: { reducedMotion: "no-preference" }, trace: "off", video: "off" } }],
});

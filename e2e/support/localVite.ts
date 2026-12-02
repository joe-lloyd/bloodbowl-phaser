import path from "node:path";
import { fileURLToPath } from "node:url";
import type { PlaywrightTestConfig } from "@playwright/test";

export const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");

export function outputDir(override: string | undefined, fallback: string): string {
  return path.resolve(override ?? path.join(REPO_ROOT, fallback));
}

export function localVite(port: number, chromium: string | undefined) {
  const baseURL = `http://localhost:${String(port)}`;
  const config: PlaywrightTestConfig = {
    testMatch: "**/*.e2e.ts",
    reporter: [["list"]],
    webServer: {
      command: `pnpm exec vite --port ${String(port)} --strictPort`,
      cwd: REPO_ROOT,
      url: baseURL,
      reuseExistingServer: true,
    },
  };
  return {
    config,
    use: {
      baseURL,
      launchOptions: chromium ? { executablePath: chromium } : {},
    },
  };
}

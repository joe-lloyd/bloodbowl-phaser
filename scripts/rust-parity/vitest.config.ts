import path from "node:path";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");

export default defineConfig({
  root,
  test: {
    globals: true,
    environment: "node",
    fileParallelism: true,
    maxWorkers: 2,
    include: [
      "__tests__/headless/**/*.test.ts",
      "__tests__/integration/base-move.test.ts",
      "__tests__/simulation/**/*.test.ts",
    ],
    exclude: ["**/batch.test.ts", "**/search.test.ts", "**/value-net-boards.test.ts", "**/lockstep-determinism.test.ts"],
    setupFiles: ["./__tests__/setup/vitest-setup.ts", "./scripts/rust-parity/harvestSetup.ts"],
  },
  resolve: { alias: { "@": path.resolve(root, "src") } },
});

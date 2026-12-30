import { execFileSync } from "node:child_process";
import { readdirSync, statSync } from "node:fs";
import path from "node:path";
import type { Plugin } from "vite";
import { cargoEnvironment } from "../src/boundary/cargo.ts";

const products = ["web.js", "web_bg.wasm", "painter.js", "painter_bg.wasm", "painter-worker.js"];

function newerThan(dir: string, since: number): boolean {
  return readdirSync(dir, { withFileTypes: true }).some((entry) => {
    const file = path.join(dir, entry.name);
    if (statSync(file).mtimeMs > since) return true;
    return entry.isDirectory() && newerThan(file, since);
  });
}

function needsBuild(): boolean {
  const built = Math.min(...products.map((name) =>
    statSync(path.join("public/rust", name), { throwIfNoEntry: false })?.mtimeMs ?? 0
  ));
  if (built === 0) return true;
  const files = ["Cargo.toml", "Cargo.lock", "rust-toolchain.toml"];
  if (files.some((file) => statSync(path.join("rust", file)).mtimeMs > built)) return true;
  return ["crates", "data", "xtask"].some((dir) => newerThan(path.join("rust", dir), built));
}

export function rustWeb(): Plugin {
  return {
    name: "rust-web",
    apply: (_config, env) => env.mode !== "test" && !env.isPreview,
    configResolved() {
      if (!needsBuild()) return;
      execFileSync("cargo", ["xtask", "web"], {
        cwd: "rust",
        env: cargoEnvironment(),
        stdio: "inherit",
      });
    },
  };
}

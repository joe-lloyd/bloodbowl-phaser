import { createHash } from "node:crypto";
import { readdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import type { Plugin } from "vite";
import { MATCH_STYLE } from "../src/game/presentation/matchStyle.ts";

const MANIFEST_FILE = "offline-manifest.json";
const SKIPPED = new Set(["sw.js", MANIFEST_FILE]);
const SHELL_FILE = /^(assets\/[^/]+\.(js|css)|(fonts|icons)\/.+|[^/]+)$/;
const CORE = "core";
const MODEL_FILE = /^sprites\/bloodbowl\/(?!sideline_)([^/]+)\/(.+)$/;
const STILL_FILE = /\/(stand|portrait\/(base|hero))\.layer$/;

type FileHashes = Record<string, string>;

interface OfflineManifest {
  shell: FileHashes;
  core: FileHashes;
  models: Record<string, FileHashes>;
  bytes: Record<string, number>;
}

interface FileFacts {
  hash: string;
  size: number;
}

async function filesUnder(root: string): Promise<string[]> {
  const entries = await readdir(root, { recursive: true, withFileTypes: true });
  return entries
    .filter((entry) => entry.isFile() && !entry.name.startsWith("."))
    .map((entry) => path.relative(root, path.join(entry.parentPath, entry.name)).split(path.sep).join("/"))
    .filter((file) => !SKIPPED.has(file))
    .filter((file) => !file.startsWith("stadium/grounds/") || `/${file}`.startsWith(`${MATCH_STYLE.stadiumPath}/`))
    .sort((a, b) => a.localeCompare(b));
}

async function factsOf(file: string): Promise<FileFacts> {
  const bytes = await readFile(file);
  return { hash: createHash("sha256").update(bytes).digest("hex").slice(0, 12), size: bytes.length };
}

function place(manifest: OfflineManifest, file: string, { hash, size }: FileFacts): void {
  const [, model, rest] = MODEL_FILE.exec(file) ?? [];
  if (SHELL_FILE.test(file)) {
    manifest.shell[`/${file}`] = hash;
    return;
  }
  if (model === undefined || rest === undefined) {
    manifest.core[`/${file}`] = hash;
    manifest.bytes[CORE] = (manifest.bytes[CORE] ?? 0) + size;
    return;
  }
  const files = manifest.models[model] ?? {};
  files[rest] = hash;
  manifest.models[model] = files;
  manifest.bytes[model] = (manifest.bytes[model] ?? 0) + size;
}

function stillBytes(facts: ReadonlyMap<string, FileFacts>): number {
  const smooth = new Set([...facts.keys()].filter((file) => file.endsWith("/stand.layer")).map((file) => MODEL_FILE.exec(file)?.[1]));
  let bytes = 0;
  for (const [file, { size }] of facts) {
    const model = MODEL_FILE.exec(file)?.[1];
    if (model !== undefined && (!smooth.has(model) || STILL_FILE.test(file))) bytes += size;
  }
  return bytes;
}

async function writeOfflineManifest(root: string): Promise<void> {
  const manifest: OfflineManifest = { shell: {}, core: {}, models: {}, bytes: {} };
  const facts = new Map<string, FileFacts>();
  const files = await filesUnder(root);
  for (const file of files) facts.set(file, await factsOf(path.join(root, file)));
  for (const [file, fact] of facts) place(manifest, file, fact);
  manifest.bytes[CORE] = (manifest.bytes[CORE] ?? 0) + stillBytes(facts);
  const build = createHash("sha256").update(JSON.stringify([manifest.shell, manifest.core])).digest("hex").slice(0, 8);
  const page = path.join(root, "index.html");
  const html = await readFile(page, "utf8");
  await writeFile(page, html.replace("<html ", () => `<html data-build="${build}" `));
  const { hash } = await factsOf(page);
  manifest.shell["/index.html"] = hash;
  await writeFile(path.join(root, MANIFEST_FILE), JSON.stringify({ ...manifest, build }));
}

export function offlineManifest(): Plugin {
  let outDir = "dist";
  return {
    name: "offline-manifest",
    apply: "build",
    configResolved(config) {
      outDir = path.resolve(config.root, config.build.outDir);
    },
    closeBundle: {
      sequential: true,
      order: "post",
      handler: () => writeOfflineManifest(outDir),
    },
  };
}

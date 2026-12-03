import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { replayLedgers } from "../catalogue-study/positionLuck";

const args = process.argv.slice(2);
const option = (name: string, fallback: string) => {
  const index = args.indexOf(name);
  return index === -1 ? fallback : (args[index + 1] ?? fallback);
};
const [run, out] = args;
if (!run || !out)
  throw new Error("usage: luck-ledger.ts <run> <out> [--shard i/n] [--position samples] [--pairs count]");
const [shard, count] = option("--shard", "0/1").split("/").map(Number);
if (shard === undefined || !count || shard >= count) throw new Error("Invalid --shard");
const samples = Number(option("--position", "0"));
const pairs = Number(option("--pairs", "0"));

const pairOf = (name: string) => name.replace(/-\d+\.json\.gz$/, "");
const rank = (pair: string) => createHash("sha256").update(pair).digest().readUInt32BE(0);
const names = readdirSync(path.join(run, "traces")).filter((name) => name.endsWith(".json.gz"));
const ranked = [...new Set(names.map((name) => pairOf(name)))].sort((a, b) => rank(a) - rank(b));
const sampled = new Set(ranked.slice(0, pairs || undefined));
const mine = names
  .filter((name) => sampled.has(pairOf(name)))
  .sort()
  .filter((_, index) => index % count === shard);

mkdirSync(out, { recursive: true });
for (const name of mine) {
  const file = path.join(out, name.replace(/\.gz$/, ""));
  const ledger = existsSync(file) ? null : await replayLedgers(path.join(run, "traces", name), samples);
  if (ledger) writeFileSync(file, JSON.stringify(ledger));
}

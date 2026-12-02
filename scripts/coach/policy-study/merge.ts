import { isDeepStrictEqual } from "node:util";
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  statSync,
  writeFileSync,
} from "node:fs";
import path from "node:path";
import {
  parseGameId,
  parseShardManifest,
  type ShardManifest,
} from "../../../src/boundary/labQueue";

const SHARED_KEYS = [
  "format",
  "sourceDigest",
  "baselineDigest",
  "baselineRevision",
  "revision",
  "runtime",
  "gameType",
  "opponent",
  "candidate",
  "candidateWeights",
  "candidateRosters",
  "candidateGameTypes",
  "jobs",
  "lab",
  "blockSize",
  "context",
] as const;

export function sharedDifference(
  reference: ShardManifest,
  other: ShardManifest
): string | undefined {
  return SHARED_KEYS.find(
    (key) => !isDeepStrictEqual(reference[key], other[key])
  );
}

export function firstPairs(manifest: ShardManifest, limit: number): string[] {
  return [...new Set(manifest.jobs.map((job) => job.pair))].slice(0, limit);
}

export const readManifest = (dir: string) =>
  parseShardManifest(readFileSync(path.join(dir, "manifest.json"), "utf8"));

const gameFile = (dir: string, id: string) =>
  path.join(dir, "games", id + ".json");
const traceFile = (dir: string, id: string) =>
  path.join(dir, "traces", id + ".json.gz");

export const played = (dir: string, id: string) =>
  existsSync(gameFile(dir, id)) && statSync(gameFile(dir, id)).size > 0;

interface Shard {
  dir: string;
  manifest: ShardManifest;
}

function readShards(dirs: string[]): [Shard, ...Shard[]] {
  const [first, ...rest] = dirs.map((dir) => ({
    dir,
    manifest: readManifest(dir),
  }));
  if (!first) throw new Error("Name at least one shard");
  for (const shard of rest) {
    const key = sharedDifference(first.manifest, shard.manifest);
    if (key) throw new Error(`shards differ on ${key}`);
  }
  return [first, ...rest];
}

function owners(shards: Shard[], ids: string[]): Map<string, Shard> {
  const owner = new Map<string, Shard>();
  for (const id of ids) {
    const found = shards.filter((shard) => played(shard.dir, id));
    const [only] = found;
    if (found.length !== 1 || !only)
      throw new Error(`${id}: played in ${String(found.length)} shards`);
    owner.set(id, only);
  }
  return owner;
}

function copyGame(shard: Shard, out: string, id: string) {
  const text = readFileSync(gameFile(shard.dir, id), "utf8");
  if (parseGameId(text) !== id)
    throw new Error(`${gameFile(shard.dir, id)} holds another game`);
  writeFileSync(gameFile(out, id), text);
  if (existsSync(traceFile(shard.dir, id)))
    copyFileSync(traceFile(shard.dir, id), traceFile(out, id));
}

function shardTable(owner: Map<string, Shard>, manifest: ShardManifest) {
  const pairOf = new Map(manifest.jobs.map((job) => [job.id, job.pair]));
  const table: Record<string, Record<string, unknown>> = {};
  for (const [id, shard] of owner) {
    const pair = pairOf.get(id) ?? id;
    const finished = statSync(gameFile(shard.dir, id)).mtime.toISOString();
    const earlier = table[pair]?.["finished"];
    table[pair] = {
      shard: shard.dir,
      host: shard.manifest.host,
      node: shard.manifest.node,
      runtime: shard.manifest["runtime"] ?? "tsx",
      workers: shard.manifest.workers,
      finished:
        typeof earlier === "string" && earlier > finished ? earlier : finished,
    };
  }
  return table;
}

export function mergeShards(merge: {
  out: string;
  shards: string[];
  pairs: number;
}): number {
  const shards = readShards(merge.shards);
  const reference = shards[0].manifest;
  const kept = new Set(firstPairs(reference, merge.pairs));
  const jobs = reference.jobs.filter((job) => kept.has(job.pair));
  const owner = owners(
    shards,
    jobs.map((job) => job.id)
  );
  mkdirSync(path.dirname(merge.out), { recursive: true });
  mkdirSync(merge.out);
  mkdirSync(path.join(merge.out, "games"));
  mkdirSync(path.join(merge.out, "traces"));
  for (const [id, shard] of owner) copyGame(shard, merge.out, id);
  writeFileSync(
    path.join(merge.out, "manifest.json"),
    JSON.stringify({ ...reference, jobs })
  );
  writeFileSync(
    path.join(merge.out, "shards.json"),
    JSON.stringify(shardTable(owner, reference), null, 2)
  );
  return owner.size;
}

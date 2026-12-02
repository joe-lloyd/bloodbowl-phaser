import { existsSync, mkdirSync, readdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { replayStudyTrace } from "../catalogue-study/replay";

const [run, out, shardFlag = "0/1"] = process.argv.slice(2);
if (!run || !out) throw new Error("usage: luck-ledger.ts <run folder> <out folder> [shard/count]");
const [shard, count] = shardFlag.split("/").map(Number);
if (shard === undefined || !count || shard >= count) throw new Error(`Invalid shard ${shardFlag}`);

mkdirSync(out, { recursive: true });
const traces = readdirSync(path.join(run, "traces"))
  .filter((name) => name.endsWith(".json.gz"))
  .sort()
  .filter((_, index) => index % count === shard);

for (const name of traces) {
  const file = path.join(out, name.replace(/\.gz$/, ""));
  if (existsSync(file)) continue;
  const replay = await replayStudyTrace(path.join(run, "traces", name));
  writeFileSync(file, JSON.stringify({ hash: replay.hash, luck: replay.observations.luck }));
}

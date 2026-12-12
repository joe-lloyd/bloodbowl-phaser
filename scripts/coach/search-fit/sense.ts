import { appendFileSync, writeFileSync } from "node:fs";
import { parseArgs } from "node:util";
import { type FitBoard } from "./model";
import { priceBoard } from "./price";
import { readLogged, shardOf } from "./schema";
import { readTheta } from "./weights";

const { values } = parseArgs({
  options: {
    boards: { type: "string", default: "sim-results/search-fit/boards.jsonl" },
    weights: { type: "string" },
    shard: { type: "string", default: "0/1" },
    picks: { type: "boolean", default: false },
    out: { type: "string", default: "sim-results/search-fit/rows.jsonl" },
  },
});

const theta = readTheta(values.weights);
const started = Date.now();
writeFileSync(values.out, "");
let done = 0;
const logged = readLogged(values.boards, shardOf(values.shard));
for await (const board of logged) {
  const options = await priceBoard(
    { save: board.save, us: board.us, theta, keep: Object.keys(board.labels.means) },
    values.picks ? "picks" : "rows"
  );
  const row: FitBoard = { id: board.id, seed: board.seed, gameType: board.gameType, labels: board.labels, hard: board.hard, options };
  appendFileSync(values.out, `${JSON.stringify(row)}\n`);
  done++;
  if (done % 50 === 0) console.log(`${String(done)} boards, ${((Date.now() - started) / done).toFixed(0)} ms a board`);
}
console.log(`${String(done)} boards priced into ${values.out} in ${((Date.now() - started) / 60_000).toFixed(1)} minutes`);

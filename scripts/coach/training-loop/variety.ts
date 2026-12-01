import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { z } from "zod";
import { parseJson } from "../../../src/boundary/json";
import type { BlockUse, PolicyUse, VarietyFile } from "./varietyFile";

const teams = z.array(z.object({ id: z.string(), rosterName: z.string() }));
const manifestSchema = z.object({ inventory: z.object({ teams }) });

const skillSeen = z.object({ side: z.number(), skill: z.string() });
const gameSchema = z.object({
  pair: z.string(),
  candidateSide: z.union([z.literal(0), z.literal(1)]),
  templates: z.tuple([z.string(), z.string()]),
  counters: z.record(z.string(), z.number()),
  skills: z.array(skillSeen),
});
type Game = z.infer<typeof gameSchema>;

const [stage = ""] = process.argv.slice(2);
if (stage === "") throw new Error("Usage: variety.ts <lab stage directory>");

const read = <Value>(file: string, schema: z.ZodType<Value>) =>
  parseJson(readFileSync(path.join(stage, file), "utf8"), schema);

const { inventory } = read("manifest.json", manifestSchema);
const rosterOf = new Map(inventory.teams.map((t) => [t.id, t.rosterName]));

const emptyUse = (): PolicyUse => ({ matches: 0, actions: {}, skills: {} });

function addUses(into: Record<string, number>, names: Iterable<string>) {
  const unique = new Set(names);
  for (const name of unique) into[name] = (into[name] ?? 0) + 1;
}

const blocks = new Map<string, BlockUse>();

function addSide(game: Game, side: 0 | 1) {
  const roster = rosterOf.get(game.templates[side]) ?? game.templates[side];
  const key = `${roster}\n${game.pair}`;
  const block = blocks.get(key) ?? {
    block: game.pair,
    candidate: emptyUse(),
    frozen: emptyUse(),
  };
  const use = side === game.candidateSide ? block.candidate : block.frozen;
  const prefix = `accepted:${String(side)}:`;
  use.matches++;
  addUses(
    use.actions,
    Object.keys(game.counters)
      .filter((key) => key.startsWith(`${prefix}declare:`))
      .map((key) => key.slice(prefix.length))
  );
  addUses(
    use.skills,
    game.skills.filter((s) => s.side === side).map((s) => s.skill)
  );
  blocks.set(key, block);
}

const files = readdirSync(path.join(stage, "games")).sort();
for (const file of files) {
  if (!file.endsWith(".json")) continue;
  const game = read(path.join("games", file), gameSchema);
  addSide(game, 0);
  addSide(game, 1);
}

const variety: VarietyFile = { format: "bb7-variety", rosters: {} };
for (const [key, block] of blocks) {
  const [roster = ""] = key.split("\n", 1);
  variety.rosters[roster] = [...(variety.rosters[roster] ?? []), block];
}
console.log(JSON.stringify(variety));

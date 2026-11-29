import path from "node:path";
import { server, teamGames, writeFiles } from "./trainingServer";

export const LOOP = "loop-20261128-120000";
export const ROUND = `training/${LOOP}/rounds/001`;
export const GRADIENT = `${ROUND}/01-gradient`;
export const CONFIRM = `${ROUND}/02-confirm`;

const unit = (n: number, plus: number[], minus: number[]) =>
  JSON.stringify({ unit: n, plus, minus, excluded: false });

export const PAIRS = [
  unit(1, [1, 1, 1, 0.5], [0, 0.5, 0, 0]),
  unit(2, [1, 0.5, 1, 1], [0.5, 0, 0, 0.5]),
  unit(3, [1, 1, 0.5, 1], [0, 0, 0.5, 0]),
].join("\n");

const BLOCKS = ["b1", "b2", "b3", "b4", "b5"];

const use = { matches: 4, actions: { "declare:move": 4 }, skills: {} };
const VARIETY = JSON.stringify({
  format: "bb7-variety",
  rosters: {
    Dwarf: BLOCKS.map((block) => ({ block, candidate: use, frozen: use })),
  },
});

export const finishLab = (folder: string, dwarf: number, orc = 1) => {
  writeFiles(folder, {
    "report/team-games.csv": teamGames(60, [
      { roster: "Dwarf", ma: 4, candidate: dwarf, frozen: 0.5 },
      { roster: "Orc", ma: 6.5, candidate: orc, frozen: 0.25 },
    ]),
    "report/variety.json": VARIETY,
    exit: "0\n",
  });
};

export async function started(rounds = 1) {
  const run = server();
  const body = { gameType: "street-bowl", rounds, games: 200 };
  const reply = await run.call("start_training", body);
  return { ...run, reply };
}

export async function gradientDone(run: ReturnType<typeof server>) {
  await run.training.tick();
  writeFiles(path.join(run.dir, GRADIENT), {
    "pairs.jsonl": PAIRS,
    exit: "0\n",
  });
  run.finish(1001);
  await run.training.tick();
}

export async function keptRound(run: ReturnType<typeof server>) {
  await gradientDone(run);
  finishLab(path.join(run.dir, CONFIRM), 0.5);
  run.finish(1002);
  await run.training.tick();
}

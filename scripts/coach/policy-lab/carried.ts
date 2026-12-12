import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { z } from "zod";
import { parseJson } from "../../../src/boundary/json";
import type { HeadlessGame } from "../../../src/headless/HeadlessGame";
import { GameConfig } from "../../../src/config/GameConfig";
import { InjuryType, type Player } from "../../../src/types/Player";
import { playerValue } from "../../../src/types/Team";
import { openTrace } from "../catalogue-study/replay";
import {
  analyzerSha256,
  annotateRun,
  annotationFiles,
  isEntry,
  replaySteps,
  verifiedHash,
} from "./lab";

const WORKERS = 4;

const tallySchema = z.object({
  late: z.number(),
  earlier: z.number(),
  lateGold: z.number(),
  earlierGold: z.number(),
});

const gameSchema = z.object({
  id: z.string(),
  pair: z.string(),
  candidateSide: z.union([z.literal(0), z.literal(1)]),
  victims: z.tuple([tallySchema, tallySchema]),
});

type Tally = z.infer<typeof tallySchema>;

type Game = z.infer<typeof gameSchema>;

const carries = (player: Player) =>
  player.injuries.includes(InjuryType.MISS_NEXT_GAME) ||
  player.injuries.includes(InjuryType.DEAD);

function carriedTracker(game: HeadlessGame) {
  const empty = (): Tally => ({
    late: 0,
    earlier: 0,
    lateGold: 0,
    earlierGold: 0,
  });
  const victims: [Tally, Tally] = [empty(), empty()];
  const seen = new Set<string>();
  const when = { late: false };
  const squad = (side: 0 | 1) =>
    game.ctx.gameService.getTeam(game.ctx.teams[side].id)?.players ?? [];
  const fresh = (player: Player) => carries(player) && !seen.has(player.id);
  const sweep = (counted: number) => {
    for (const side of [0, 1] as const) {
      const hurt = squad(side).filter((player) => fresh(player));
      for (const player of hurt) seen.add(player.id);
      const [count, gold] = when.late
        ? (["late", "lateGold"] as const)
        : (["earlier", "earlierGold"] as const);
      const thousands =
        hurt.reduce((sum, player) => sum + playerValue(player), 0) / 1000;
      victims[side][count] += counted * hurt.length;
      victims[side][gold] += counted * thousands;
    }
  };
  sweep(0);
  const before = () => {
    sweep(1);
    const { turn } = game.ctx.gameService.getState();
    when.late =
      turn.isHalf2 && turn.turnNumber >= GameConfig.TURNS_PER_HALF - 1;
  };
  return {
    victims,
    before,
    finish: () => {
      sweep(1);
    },
  };
}

async function annotateTrace(file: string) {
  const { recording, game } = openTrace(file);
  const tracker = carriedTracker(game);
  await replaySteps({ game, recording, before: tracker.before });
  tracker.finish();
  return { victims: tracker.victims, hash: verifiedHash(game, recording, "Carried") };
}

const perHundred = (count: number, games: number) =>
  Math.round((1000 * count) / games) / 10;

function rates(games: readonly Game[], side: "candidate" | "frozen") {
  const victimOf = (game: Game) =>
    side === "candidate" ? 1 - game.candidateSide : game.candidateSide;
  const total = (key: keyof Tally) =>
    games.reduce((sum, game) => sum + (game.victims[victimOf(game)]?.[key] ?? 0), 0);
  return {
    late: perHundred(total("late"), games.length),
    earlier: perHundred(total("earlier"), games.length),
    lateGold: perHundred(total("lateGold"), games.length),
    earlierGold: perHundred(total("earlierGold"), games.length),
  };
}

function netInterval(games: readonly Game[], key: keyof Tally) {
  const blocks = new Map<string, number[]>();
  for (const game of games) {
    const caused = game.victims[1 - game.candidateSide]?.[key] ?? 0;
    const suffered = game.victims[game.candidateSide][key];
    blocks.set(game.pair, [...(blocks.get(game.pair) ?? []), caused - suffered]);
  }
  const means = [...blocks.values()].map(
    (nets) => nets.reduce((sum, net) => sum + net, 0) / nets.length
  );
  const mean = means.reduce((sum, value) => sum + value, 0) / means.length;
  const spread =
    means.reduce((sum, value) => sum + (value - mean) ** 2, 0) /
    Math.max(1, means.length - 1);
  const half = 1.96 * Math.sqrt(spread / means.length);
  return {
    mean: perHundred(mean, 1),
    low: perHundred(mean - half, 1),
    high: perHundred(mean + half, 1),
  };
}

async function main() {
  const entry = fileURLToPath(import.meta.url);
  const lab = await annotateRun({
    entry,
    folder: "carried",
    workers: WORKERS,
    annotate: async (file, job) => ({
      id: job.id,
      pair: typeof job["pair"] === "string" ? job["pair"] : job.id,
      candidateSide: job.candidateSide,
      ...(await annotateTrace(file)),
    }),
  });
  if (!lab) return;
  const { run, out, manifest } = lab;
  const games = annotationFiles(out, manifest.jobs.length, "carried").map(
    (file) => parseJson(readFileSync(path.join(out, file), "utf8"), gameSchema)
  );
  const receipt = {
    revision: manifest.revision,
    analyzerSha256: analyzerSha256(entry),
    games: games.length,
    perHundredTeamMatches: {
      causedByCandidate: rates(games, "candidate"),
      causedByFrozen: rates(games, "frozen"),
      netLate: netInterval(games, "late"),
      netEarlier: netInterval(games, "earlier"),
      netLateGold: netInterval(games, "lateGold"),
      netEarlierGold: netInterval(games, "earlierGold"),
    },
    scope:
      "A carried casualty is a Miss Next Game or Dead result recorded on a player during the match. Late means each team's last two turns of the second half. Gold is the injured players' value in thousands. Net is the candidate's carried casualties caused minus suffered, per 100 team-matches, with a 95% interval over pairs.",
  };
  writeFileSync(
    path.join(run, "carried-summary.json"),
    JSON.stringify(receipt, null, 2)
  );
  console.log(JSON.stringify(receipt));
}
if (isEntry(import.meta.url)) await main();

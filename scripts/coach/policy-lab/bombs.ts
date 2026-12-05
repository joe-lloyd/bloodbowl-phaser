import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { z } from "zod";
import { parseJson } from "../../../src/boundary/json";
import type { HeadlessGame } from "../../../src/headless/HeadlessGame";
import type { HeadlessCommand } from "../../../src/headless/protocol";
import { PassController } from "../../../src/game/controllers/PassController";
import { GameEventNames } from "../../../src/types/events";
import { PlayerStatus } from "../../../src/types/Player";
import type { Player } from "../../../src/types/Player";
import { openTrace } from "../catalogue-study/replay";
import {
  annotateRun,
  annotationFiles,
  isEntry,
  replaySteps,
  verifiedHash,
} from "./lab";

const tallySchema = z.object({
  bombs: z.number(),
  blasts: z.number(),
  inReach: z.number(),
  opponentsDown: z.number(),
  opponentsOut: z.number(),
  ownDown: z.number(),
  turnovers: z.number(),
  quick: z.number(),
  short: z.number(),
  marked: z.number(),
});
type Tally = z.infer<typeof tallySchema>;

const gameSchema = z.object({
  candidateSide: z.number(),
  sides: z.tuple([tallySchema, tallySchema]),
});

const tally = (): Tally => ({
  bombs: 0,
  blasts: 0,
  inReach: 0,
  opponentsDown: 0,
  opponentsOut: 0,
  ownDown: 0,
  turnovers: 0,
  quick: 0,
  short: 0,
  marked: 0,
});

const OFF_PITCH = new Set<PlayerStatus>([
  PlayerStatus.KO,
  PlayerStatus.INJURED,
  PlayerStatus.DEAD,
]);

interface Bomb {
  side: 0 | 1;
  blasted: boolean;
  caught: Set<Player>;
}

function within(player: Player, x: number, y: number): boolean {
  const at = player.gridPosition;
  return (
    at !== undefined && Math.max(Math.abs(at.x - x), Math.abs(at.y - y)) <= 1
  );
}

type BombCommand = Extract<HeadlessCommand, { type: "throw-bomb" }>;

function countThrow(game: HeadlessGame, into: Tally, aim: BombCommand) {
  const service = game.ctx.gameService;
  const thrower = service.getPlayerById(aim.throwerId);
  const from = thrower?.gridPosition;
  if (!thrower || !from) return;
  const range = PassController.rangeValue(from, aim);
  if (range === 0) into.quick++;
  else if (range === 1) into.short++;
  const opponents = service.getOpponents(thrower.teamId);
  if (service.getCatchController().countMarkingOpponents(from, opponents) > 0)
    into.marked++;
}

function watchBombs(game: HeadlessGame, sides: [Tally, Tally]) {
  const teams = game.ctx.teams;
  const sideOf = (playerId: string): 0 | 1 =>
    teams[0].players.some((p) => p.id === playerId) ? 0 : 1;
  let open: Bomb | null = null;
  const bus = game.ctx.eventBus;
  bus.on(GameEventNames.BombExploded, ({ x, y }) => {
    if (!open) return;
    open.blasted = true;
    sides[open.side].blasts++;
    const opponents = teams[open.side === 0 ? 1 : 0].players;
    const caught = opponents.filter((p) => within(p, x, y));
    for (const p of caught) open.caught.add(p);
    sides[open.side].inReach += caught.length;
  });
  bus.on(GameEventNames.PlayerKnockedDown, ({ playerId }) => {
    if (!open?.blasted) return;
    const own = sideOf(playerId) === open.side;
    sides[open.side][own ? "ownDown" : "opponentsDown"]++;
  });
  bus.on(GameEventNames.Turnover, ({ teamId }) => {
    if (open && teams[open.side].id === teamId) sides[open.side].turnovers++;
  });
  const settle = () => {
    if (!open) return;
    for (const p of open.caught)
      if (OFF_PITCH.has(p.status)) sides[open.side].opponentsOut++;
    open = null;
  };
  bus.on(GameEventNames.TurnStarted, settle);
  return {
    settle,
    thrown(command: BombCommand) {
      settle();
      const side = sideOf(command.throwerId);
      sides[side].bombs++;
      countThrow(game, sides[side], command);
      open = { side, blasted: false, caught: new Set() };
    },
  };
}

async function bombsOfTrace(file: string) {
  const { recording, game } = openTrace(file);
  const sides: [Tally, Tally] = [tally(), tally()];
  const bombs = watchBombs(game, sides);
  await replaySteps({
    game,
    recording,
    before: ({ command, ok }) => {
      if (command.type === "declare-action") bombs.settle();
      if (command.type === "throw-bomb" && ok) bombs.thrown(command);
    },
  });
  bombs.settle();
  verifiedHash(game, recording, "Bomb");
  return { sides };
}

const add = (into: Tally, from: Tally) => {
  for (const key of tallySchema.keyof().options) into[key] += from[key];
};

async function main() {
  const lab = await annotateRun({
    entry: fileURLToPath(import.meta.url),
    folder: "bombs",
    workers: 4,
    annotate: async (file, job) => ({
      candidateSide: job.candidateSide,
      ...(await bombsOfTrace(file)),
    }),
  });
  if (!lab) return;
  const { run, out, manifest } = lab;
  const policies = { candidate: tally(), frozen: tally() };
  for (const file of annotationFiles(out, manifest.jobs.length, "bomb")) {
    const game = parseJson(
      readFileSync(path.join(out, file), "utf8"),
      gameSchema
    );
    for (const [index, side] of game.sides.entries())
      add(
        policies[index === game.candidateSide ? "candidate" : "frozen"],
        side
      );
  }
  const receipt = {
    revision: manifest.revision,
    games: manifest.jobs.length,
    policies,
    scope:
      "A bomb is a throw-bomb command the engine accepted. In reach counts opponents in the blast square or beside it; down counts players the blast knocked over; out counts opponents in reach who were KO'd, injured or dead when the activation ended. Quick and short count the range band of the aim; marked counts bombs thrown from a square an opponent marked.",
  };
  writeFileSync(
    path.join(run, "bombs-summary.json"),
    JSON.stringify(receipt, null, 2)
  );
  console.log(JSON.stringify(receipt.policies));
}
if (isEntry(import.meta.url)) await main();

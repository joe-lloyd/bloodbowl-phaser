import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { z } from "zod";
import { parseJson } from "../../../src/boundary/json";
import type { HeadlessGame } from "../../../src/headless/HeadlessGame";
import type { HeadlessCommand } from "../../../src/headless/protocol";
import { GameEventNames } from "../../../src/types/events";
import type { Player } from "../../../src/types/Player";
import { openTrace } from "../catalogue-study/replay";
import {
  annotateRun,
  annotationFiles,
  isEntry,
  replaySteps,
  verifiedHash,
  writeReceipt,
} from "./lab";

const tallySchema = z.object({
  swings: z.number(),
  lurches: z.number(),
  opponentHits: z.number(),
  ownHits: z.number(),
  ownHitsOnMovers: z.number(),
  swingsWithOwnHit: z.number(),
  ownDown: z.number(),
  turnovers: z.number(),
  movedNextTo: z.number(),
  movedWithinTwo: z.number(),
});
type Tally = z.infer<typeof tallySchema>;

const sidesSchema = z.tuple([
  z.record(z.string(), tallySchema),
  z.record(z.string(), tallySchema),
]);
const gameSchema = z.object({
  candidateSide: z.number(),
  sides: sidesSchema,
});
type Sides = z.infer<typeof sidesSchema>;

const tally = (): Tally => ({
  swings: 0,
  lurches: 0,
  opponentHits: 0,
  ownHits: 0,
  ownHitsOnMovers: 0,
  swingsWithOwnHit: 0,
  ownDown: 0,
  turnovers: 0,
  movedNextTo: 0,
  movedWithinTwo: 0,
});

type Square = NonNullable<Player["gridPosition"]>;
type Phase = "receiving-first" | "kicking-first" | "later";

interface Turn {
  side: 0 | 1;
  phase: Phase;
  declared: number;
  start: Map<string, Square | undefined>;
}

interface Swing {
  side: 0 | 1;
  fanaticId: string;
  tally: Tally;
  movers: Set<string>;
  lurchHitOwn: boolean;
  lurchHitOpponent: boolean;
  lurchBlocked: boolean;
  hitOwn: boolean;
  turnover: boolean;
}

const LAST_INDEX = 7;

interface Watch {
  teams: HeadlessGame["ctx"]["teams"];
  sides: Sides;
  drive: Set<string>;
  turn: Turn | null;
  swing: Swing | null;
}

const gap = (a: Square | undefined, b: Square | undefined) =>
  a && b ? Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y)) : Infinity;

const teamSide = (watch: Watch, teamId: string): 0 | 1 =>
  watch.teams[0].id === teamId ? 0 : 1;

const playerSide = (watch: Watch, playerId: string): 0 | 1 =>
  watch.teams[0].players.some((p) => p.id === playerId) ? 0 : 1;

function close(watch: Watch) {
  const { swing } = watch;
  if (!swing) return;
  if (swing.hitOwn) swing.tally.swingsWithOwnHit++;
  if (swing.turnover) swing.tally.turnovers++;
  watch.swing = null;
}

function hitOwn(watch: Watch, playerId: string) {
  const { swing } = watch;
  if (!swing || swing.lurchHitOwn) return;
  swing.lurchHitOwn = true;
  swing.hitOwn = true;
  swing.tally.ownHits++;
  if (swing.movers.has(playerId)) swing.tally.ownHitsOnMovers++;
}

function startTurn(watch: Watch, teamId: string) {
  close(watch);
  const side = teamSide(watch, teamId);
  let phase: Phase = "later";
  if (!watch.drive.has(teamId))
    phase = watch.drive.size === 0 ? "receiving-first" : "kicking-first";
  watch.drive.add(teamId);
  const start = new Map(
    watch.teams[side].players.map((p) => [
      p.id,
      p.gridPosition && { ...p.gridPosition },
    ])
  );
  watch.turn = { side, phase, declared: 0, start };
}

function collided(watch: Watch, attackerId: string, defenderId: string) {
  const { swing } = watch;
  if (swing?.fanaticId !== attackerId) return;
  swing.lurchBlocked = true;
  if (playerSide(watch, defenderId) === swing.side) {
    hitOwn(watch, defenderId);
    return;
  }
  if (swing.lurchHitOpponent) return;
  swing.lurchHitOpponent = true;
  swing.tally.opponentHits++;
}

const ownBystander = (watch: Watch, playerId: string) =>
  watch.swing !== null &&
  playerId !== watch.swing.fanaticId &&
  playerSide(watch, playerId) === watch.swing.side;

function listen(game: HeadlessGame, watch: Watch) {
  const bus = game.ctx.eventBus;
  bus.on(GameEventNames.TurnStarted, ({ teamId }) => {
    startTurn(watch, teamId);
  });
  bus.on(GameEventNames.KickoffTurnStarted, () => {
    close(watch);
    watch.turn = null;
  });
  bus.on(GameEventNames.DriveEnded, () => {
    close(watch);
    watch.drive.clear();
  });
  bus.on(GameEventNames.BlockDiceRolled, ({ attackerId, defenderId }) => {
    collided(watch, attackerId, defenderId);
  });
  bus.on(GameEventNames.ArmorRolled, ({ playerId }) => {
    if (ownBystander(watch, playerId) && !watch.swing?.lurchBlocked)
      hitOwn(watch, playerId);
  });
  bus.on(GameEventNames.PlayerKnockedDown, ({ playerId }) => {
    if (watch.swing && ownBystander(watch, playerId))
      watch.swing.tally.ownDown++;
  });
  bus.on(GameEventNames.Turnover, ({ teamId }) => {
    if (watch.swing && teamSide(watch, teamId) === watch.swing.side)
      watch.swing.turnover = true;
  });
}

interface Reach {
  turn: Turn;
  fanatic: Player;
  mates: Player[];
}

function movedInto({ turn, fanatic, mates }: Reach, radius: number): boolean {
  return mates.some(
    (mate) =>
      gap(mate.gridPosition, fanatic.gridPosition) <= radius &&
      gap(turn.start.get(mate.id), fanatic.gridPosition) > radius
  );
}

function openSwing(watch: Watch, turn: Turn, fanatic: Player) {
  const key = `${turn.phase}/${String(Math.min(turn.declared, LAST_INDEX))}`;
  const own = (watch.sides[turn.side][key] ??= tally());
  own.swings++;
  const mates = watch.teams[turn.side].players.filter(
    (p) => p.id !== fanatic.id
  );
  const reach: Reach = { turn, fanatic, mates };
  if (movedInto(reach, 1)) own.movedNextTo++;
  if (movedInto(reach, 2)) own.movedWithinTwo++;
  watch.swing = {
    side: turn.side,
    fanaticId: fanatic.id,
    tally: own,
    movers: new Set(
      mates
        .filter((p) => gap(turn.start.get(p.id), p.gridPosition) > 0)
        .map((p) => p.id)
    ),
    lurchHitOwn: false,
    lurchHitOpponent: false,
    lurchBlocked: false,
    hitOwn: false,
    turnover: false,
  };
}

function declared(watch: Watch, playerId: string, action: string) {
  close(watch);
  const { turn } = watch;
  if (!turn || playerSide(watch, playerId) !== turn.side) return;
  turn.declared++;
  const fanatic = watch.teams[turn.side].players.find((p) => p.id === playerId);
  if (action === "ballAndChain" && fanatic) openSwing(watch, turn, fanatic);
}

function onCommand(watch: Watch, command: HeadlessCommand) {
  if (command.type === "declare-action")
    declared(watch, command.playerId, command.action);
  const { swing } = watch;
  if (command.type !== "ball-and-chain" || !swing) return;
  swing.tally.lurches++;
  swing.lurchHitOwn = false;
  swing.lurchHitOpponent = false;
  swing.lurchBlocked = false;
}

async function swingsOfTrace(file: string) {
  const { recording, game } = openTrace(file);
  const watch: Watch = {
    teams: game.ctx.teams,
    sides: [{}, {}],
    drive: new Set(),
    turn: null,
    swing: null,
  };
  listen(game, watch);
  await replaySteps({
    game,
    recording,
    before: ({ command, ok }) => {
      if (ok) onCommand(watch, command);
    },
  });
  close(watch);
  verifiedHash(game, recording, "Swing");
  return { sides: watch.sides };
}

function addInto(into: Record<string, Tally>, from: Record<string, Tally>) {
  for (const [key, t] of Object.entries(from)) {
    const own = (into[key] ??= tally());
    for (const name of tallySchema.keyof().options) own[name] += t[name];
  }
}

async function main() {
  const lab = await annotateRun({
    entry: fileURLToPath(import.meta.url),
    folder: "swings",
    workers: 8,
    annotate: async (file, job) => ({
      candidateSide: job.candidateSide,
      ...(await swingsOfTrace(file)),
    }),
  });
  if (!lab) return;
  const { run, out, manifest } = lab;
  const policies: Record<"candidate" | "frozen", Record<string, Tally>> = {
    candidate: {},
    frozen: {},
  };
  for (const file of annotationFiles(out, manifest.jobs.length, "swing")) {
    const game = parseJson(
      readFileSync(path.join(out, file), "utf8"),
      gameSchema
    );
    for (const [index, side] of game.sides.entries())
      addInto(
        policies[index === game.candidateSide ? "candidate" : "frozen"],
        side
      );
  }
  const receipt = {
    revision: manifest.revision,
    games: manifest.jobs.length,
    policies,
    scope:
      "Keys are turn/activation index: a team's first turn of a drive (receiving or kicking) or a later turn, then the Ball & Chain declaration's place among that team's declarations that turn, 7 meaning 7 or later. A lurch hits a team-mate when the Fanatic blocks one, or pushes one lying in his path without a block; a team-mate knocked over by a chain push counts as own down, not as a hit; movers are team-mates who left their turn-start square before he was declared; moved next to and within two count swings where such a team-mate ended inside that distance of him from outside it.",
  };
  writeReceipt(run, "swings-summary.json", receipt);
}
if (isEntry(import.meta.url)) await main();

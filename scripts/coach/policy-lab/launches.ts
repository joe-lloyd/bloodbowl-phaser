import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { z } from "zod";
import { parseJson } from "../../../src/boundary/json";
import { groundBall } from "../../../src/game/rules/balls";
import type { HeadlessGame } from "../../../src/headless/HeadlessGame";
import type { HeadlessCommand } from "../../../src/headless/protocol";
import {
  isRightStuffEligible,
  teamMateModes,
} from "../../../src/game/rules/throwTeammate";
import { GameEventNames } from "../../../src/types/events";
import { PlayerStatus, type Player } from "../../../src/types/Player";
import { SkillType, hasSkill } from "../../../src/types/Skills";
import { openTrace } from "../catalogue-study/replay";
import {
  annotateRun,
  annotationFiles,
  isEntry,
  replaySteps,
  verifiedHash,
} from "./lab";

const tallySchema = z.object({
  throws: z.number(),
  carrierThrows: z.number(),
  kicks: z.number(),
  diverThrows: z.number(),
  diverAimedAt: z.number(),
  diverCrashes: z.number(),
  lethalThrows: z.number(),
  movedFirst: z.number(),
  safeLandings: z.number(),
  crashes: z.number(),
  ownCrashes: z.number(),
  crashOut: z.number(),
  crashCasualties: z.number(),
  turnovers: z.number(),
  thrownActed: z.number(),
  thrownScored: z.number(),
  pickupHandoffs: z.number(),
  launchHandoffs: z.number(),
  chainThrows: z.number(),
  chains: z.number(),
  turnsEnded: z.number(),
  parkedTurns: z.number(),
  diverParked: z.number(),
});
type Tally = z.infer<typeof tallySchema>;
type Key = keyof Tally;
type Side = 0 | 1;

const gameSchema = z.object({
  candidateSide: z.number(),
  rosters: z.tuple([z.string(), z.string()]),
  sides: z.tuple([tallySchema, tallySchema]),
});

const tally = (): Tally =>
  tallySchema.parse(
    Object.fromEntries(tallySchema.keyof().options.map((k) => [k, 0]))
  );

const OUT = new Set<PlayerStatus>([
  PlayerStatus.KO,
  PlayerStatus.INJURED,
  PlayerStatus.DEAD,
]);
const HURT = new Set<PlayerStatus>([PlayerStatus.INJURED, PlayerStatus.DEAD]);

function beside(a: Player, b: Player): boolean {
  const [p, q] = [a.gridPosition, b.gridPosition];
  if (!p || !q) return false;
  return Math.max(Math.abs(p.x - q.x), Math.abs(p.y - q.y)) === 1;
}

const standingThrower = (p: Player) =>
  p.status === PlayerStatus.ACTIVE && teamMateModes(p).length > 0;

interface Turn {
  receiver: string | null;
  thrown: string | null;
  chained: boolean;
  scored: boolean;
}

const freshTurn = (): Turn => ({
  receiver: null,
  thrown: null,
  chained: false,
  scored: false,
});

type ThrowCommand = Extract<HeadlessCommand, { type: "throw-teammate" }>;
type Declare = Extract<HeadlessCommand, { type: "declare-action" }>;
type Handoff = Extract<HeadlessCommand, { type: "handoff" }>;

class LaunchWatch {
  readonly sides: [Tally, Tally] = [tally(), tally()];
  private turns: [Turn, Turn] = [freshTurn(), freshTurn()];
  private open: { side: Side; crashed: Set<Player>; diver: boolean } | null =
    null;
  private moved: string | null = null;
  private carrierAtDeclare: string | null = null;
  private lastSide: Side | null = null;
  private readonly game: HeadlessGame;

  constructor(game: HeadlessGame) {
    this.game = game;
    const bus = game.ctx.eventBus;
    bus.on(GameEventNames.PlayerKnockedDown, ({ playerId }) => {
      this.knockedDown(playerId);
    });
    bus.on(GameEventNames.ThrowTeammateLanded, ({ throwerId, safeLanding }) => {
      if (safeLanding) this.count(this.sideOf(throwerId), "safeLandings");
    });
    bus.on(GameEventNames.Turnover, ({ teamId }) => {
      if (this.open?.side === this.sideOf(teamId))
        this.count(this.open.side, "turnovers");
    });
    bus.on(GameEventNames.Touchdown, ({ teamId, scorerId }) => {
      this.touchdown(this.sideOf(teamId), scorerId);
    });
    bus.on(GameEventNames.TurnStarted, () => {
      this.turnStarted();
    });
  }

  private get service() {
    return this.game.ctx.gameService;
  }

  private sideOf(id: string): Side {
    const home = this.game.ctx.teams[0];
    return home.id === id || home.players.some((p) => p.id === id) ? 0 : 1;
  }

  private count(side: Side, key: Key) {
    this.sides[side][key]++;
  }

  private holderId(): string | null {
    const at = groundBall(this.service.getState());
    const holder = at ? this.service.getPlayerAt(at.x, at.y) : undefined;
    return holder?.status === PlayerStatus.ACTIVE ? holder.id : null;
  }

  private knockedDown(playerId: string) {
    const open = this.open;
    if (!open || this.turns[open.side].thrown === playerId) return;
    const victim = this.service.getPlayerById(playerId);
    if (!victim) return;
    if (this.sideOf(playerId) === open.side) this.count(open.side, "ownCrashes");
    else {
      this.count(open.side, "crashes");
      if (open.diver) this.count(open.side, "diverCrashes");
      open.crashed.add(victim);
    }
  }

  private touchdown(side: Side, scorerId: string | undefined) {
    const turn = this.turns[side];
    if (!scorerId || scorerId !== turn.thrown || turn.scored) return;
    turn.scored = true;
    this.count(side, "thrownScored");
    if (turn.chained) this.count(side, "chains");
  }

  private turnStarted() {
    this.settle();
    if (this.lastSide !== null) this.parked(this.lastSide);
    const active = this.service.getState().activeTeamId;
    this.lastSide = active ? this.sideOf(active) : null;
    this.turns = [freshTurn(), freshTurn()];
  }

  private parked(side: Side) {
    this.count(side, "turnsEnded");
    const players = this.game.ctx.teams[side].players;
    const sitters = players.filter(
      (p) =>
        p.status === PlayerStatus.ACTIVE &&
        isRightStuffEligible(p) &&
        players.some((t) => t.id !== p.id && standingThrower(t) && beside(p, t))
    );
    if (sitters.length > 0) this.count(side, "parkedTurns");
    if (sitters.some((p) => hasSkill(p.skills, SkillType.SWOOP)))
      this.count(side, "diverParked");
  }

  settle() {
    if (!this.open) return;
    for (const p of this.open.crashed) {
      if (OUT.has(p.status)) this.count(this.open.side, "crashOut");
      if (HURT.has(p.status)) this.count(this.open.side, "crashCasualties");
    }
    this.open = null;
  }

  step(command: HeadlessCommand) {
    if (command.type === "declare-action") this.declared(command);
    else if (command.type === "move") this.moved = command.playerId;
    else if (command.type === "handoff") this.handedOff(command);
    else if (command.type === "throw-teammate") this.thrown(command);
  }

  private declared(command: Declare) {
    this.settle();
    this.moved = null;
    this.carrierAtDeclare = this.holderId();
    const side = this.sideOf(command.playerId);
    if (this.turns[side].thrown === command.playerId)
      this.count(side, "thrownActed");
  }

  private handedOff(command: Handoff) {
    const side = this.sideOf(command.playerId);
    if (this.carrierAtDeclare !== command.playerId)
      this.count(side, "pickupHandoffs");
    const receiver = this.service.getPlayerById(command.targetId);
    if (!receiver || !isRightStuffEligible(receiver)) return;
    const acted = this.service.getState().turn.activatedPlayerIds;
    const ready = this.game.ctx.teams[side].players.some(
      (t) => standingThrower(t) && !acted.has(t.id) && beside(t, receiver)
    );
    if (!ready) return;
    this.count(side, "launchHandoffs");
    this.turns[side].receiver = receiver.id;
  }

  private thrown(command: ThrowCommand) {
    this.settle();
    const side = this.sideOf(command.throwerId);
    const mate = this.service.getPlayerById(command.teammateId);
    const carrying = this.holderId() === command.teammateId;
    const has = (skill: SkillType) =>
      mate !== undefined && hasSkill(mate.skills, skill);
    const diver = has(SkillType.SWOOP);
    const aimedAt = this.service.getPlayerAt(command.x, command.y);
    const atOpponent =
      aimedAt !== undefined && this.sideOf(aimedAt.id) !== side;
    const flags: [boolean, Key][] = [
      [true, "throws"],
      [carrying, "carrierThrows"],
      [command.mode === "kick", "kicks"],
      [this.moved === command.throwerId, "movedFirst"],
      [diver, "diverThrows"],
      [diver && atOpponent, "diverAimedAt"],
      [has(SkillType.LETHAL_FLIGHT), "lethalThrows"],
    ];
    for (const [on, key] of flags) if (on) this.count(side, key);
    const turn = this.turns[side];
    turn.thrown = command.teammateId;
    if (carrying && turn.receiver === command.teammateId) {
      turn.chained = true;
      this.count(side, "chainThrows");
    }
    this.open = { side, crashed: new Set(), diver };
  }
}

async function launchesOfTrace(file: string) {
  const { recording, game } = openTrace(file);
  const watch = new LaunchWatch(game);
  await replaySteps({
    game,
    recording,
    before: ({ command, ok }) => {
      if (ok) watch.step(command);
    },
  });
  watch.settle();
  verifiedHash(game, recording, "Launch");
  const rosters = [
    game.ctx.teams[0].rosterName,
    game.ctx.teams[1].rosterName,
  ] as const;
  return { rosters, sides: watch.sides };
}

const add = (into: Tally, from: Tally) => {
  for (const key of tallySchema.keyof().options) into[key] += from[key];
};

type Row = Tally & { teamMatches: number };

function summarise(out: string, files: readonly string[]) {
  const policies = { candidate: tally(), frozen: tally() };
  const rosters: Record<string, Row> = {};
  for (const file of files) {
    const game = parseJson(
      readFileSync(path.join(out, file), "utf8"),
      gameSchema
    );
    for (const [index, side] of game.sides.entries()) {
      const policy = index === game.candidateSide ? "candidate" : "frozen";
      add(policies[policy], side);
      const name = `${policy}/${game.rosters[index] ?? "?"}`;
      const row = (rosters[name] ??= { ...tally(), teamMatches: 0 });
      add(row, side);
      row.teamMatches++;
    }
  }
  return { policies, rosters };
}

async function main() {
  const lab = await annotateRun({
    entry: fileURLToPath(import.meta.url),
    folder: "launches",
    workers: 4,
    annotate: async (file, job) => ({
      candidateSide: job.candidateSide,
      ...(await launchesOfTrace(file)),
    }),
  });
  if (!lab) return;
  const { run, out, manifest } = lab;
  const files = annotationFiles(out, manifest.jobs.length, "launch");
  const receipt = {
    revision: manifest.revision,
    games: manifest.jobs.length,
    ...summarise(out, files),
    scope:
      "Counts per side over the run; each game is one team-match per policy. A throw is an accepted throw-teammate command; a Doom Diver throw is one of a Swoop player, aimed at an opponent when an opponent stands on the aimed square. Crashes count opponents knocked down while a throw resolved, and Doom Diver crashes those of a Swoop player's throw; out and casualties count those KO'd, or injured or dead, when the next action began. A launch hand-off goes to a Right Stuff player beside an unacted thrower; a chain throw throws that receiver with the ball in the same turn, and a chain is one he then scores. Parked turns end with a Right Stuff player standing beside a standing thrower.",
  };
  writeFileSync(
    path.join(run, "launches-summary.json"),
    JSON.stringify(receipt, null, 2)
  );
  console.log(JSON.stringify(receipt.policies));
}
if (isEntry(import.meta.url)) await main();

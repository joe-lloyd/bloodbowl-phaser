import { appendFileSync, mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { HeadlessGame } from "../../../src/headless/HeadlessGame";
import { stabilizeIds } from "../../../src/headless/createHeadlessGame";
import type { HeadlessCommand } from "../../../src/headless/protocol";
import { GamePhase } from "../../../src/types/GameState";
import type { Player } from "../../../src/types/Player";
import { type Coach } from "../../../src/simulation/coach";
import { runMatch } from "../../../src/simulation/runMatch";
import { type CoachRng, createCoachRng } from "../../../src/simulation/rng";
import { createPlannerCoach } from "../../../src/simulation/ai/planner";
import { readGameType } from "../../../src/game/variants/gameTypes";
import { gameTypeRules } from "../../../src/game/variants/gameTypeRules";
import { pairFrame } from "../../../src/game/variants/activeMatch";
import { spotOf, squareAt } from "../../../src/game/rules/frames";
import { SetupValidator } from "../../../src/game/validators/SetupValidator";
import { labInventory } from "../policy-lab/teams";
import { driveResults, scoreOf, setupExplorer } from "../drive-scores";

const [out = "", from = "0", count = "1", type = "sevens"] =
  process.argv.slice(2);
const file = path.resolve(out);
mkdirSync(path.dirname(file), { recursive: true });
writeFileSync(file, "");
const SEEDS = 83_000_000;
const gameType = readGameType(type);
const { venues } = gameTypeRules(gameType);
const variants = labInventory(gameType);

interface Placed {
  readonly back: number;
  readonly lane: number;
  readonly traits: readonly number[];
  readonly skills: readonly string[];
}

interface Drive {
  readonly side: 0 | 1;
  readonly kicking: boolean;
  readonly turn: number;
  readonly before: readonly [number, number];
  readonly players: readonly Placed[];
}

const PLACE = "place-player";
type Placement = Extract<HeadlessCommand, { type: typeof PLACE }>;
type Positions = readonly Placement[];

function shuffled<T>(items: readonly T[], rng: CoachRng): T[] {
  return items
    .map((item) => ({ item, order: rng.next() }))
    .sort((a, b) => a.order - b.order)
    .map(({ item }) => item);
}

interface Mixing {
  readonly eligible: readonly Player[];
  readonly isTeam1: boolean;
  readonly rng: CoachRng;
}

function firstLegal(
  { eligible, isTeam1 }: Mixing,
  fallback: Positions,
  propose: () => Positions
): Positions {
  const captain = eligible.find((p) => p.teamCaptain)?.id;
  const validator = new SetupValidator();
  for (let tries = 0; tries < 20; tries++) {
    const positions = propose();
    const { valid } = validator.validateFormation({
      positions: [...positions],
      isTeam1,
      availablePlayerCount: eligible.length,
    });
    if (valid && (!captain || positions.some((p) => p.playerId === captain)))
      return positions;
  }
  return fallback;
}

function mixed(base: Positions, mixing: Mixing): Positions {
  const { eligible, isTeam1, rng } = mixing;
  const frame = pairFrame(isTeam1);
  const { scrimmage, width } = frame.arm;
  const swap = () => {
    const order = shuffled(eligible, rng);
    return base.map((p, i) => ({ ...p, playerId: order[i]?.id ?? p.playerId }));
  };
  let positions = rng.next() < 0.65 ? firstLegal(mixing, base, swap) : base;
  const moves = rng.next() < 0.3 ? 0 : 1 + rng.int(4);
  for (let move = 0; move < moves; move++) {
    const before = positions;
    positions = firstLegal(mixing, before, () => {
      const index = rng.int(before.length);
      const depth = Math.min(scrimmage, rng.int(6));
      const square = squareAt(frame, scrimmage - depth, rng.int(width));
      return before.map((p, i) => (i === index ? { ...p, ...square } : p));
    });
  }
  return positions;
}

function placedOf(position: Placement, player: Player, isTeam1: boolean): Placed {
  const { back, lane } = spotOf(pairFrame(isTeam1), position);
  const { MA, ST, AG, PA, AV } = player.stats;
  return {
    back,
    lane,
    traits: [MA, ST, AG, PA, AV],
    skills: player.skills.map((s) => s.type),
  };
}

function explorer(side: 0 | 1, rng: CoachRng, drives: Drive[]): Coach {
  const isTeam1 = side === 0;
  return setupExplorer(createPlannerCoach(), ({ point, game }, setups) => {
    const gs = game.ctx.gameService;
    const state = gs.getState();
    const team = game.ctx.teams[side];
    const eligible = team.players.filter((p) => gs.isSetupEligible(p.id));
    const base = rng.pick(setups);
    const positions = mixed(base.commands.filter((c) => c.type === PLACE), { eligible, isTeam1, rng });
    drives.push({
      side,
      kicking: state.setup?.kickingTeamId === point.teamId,
      turn: state.turn.turnNumber,
      before: scoreOf(game),
      players: positions.flatMap((p) => {
        const player = eligible.find(({ id }) => id === p.playerId);
        return player ? [placedOf(p, player, isTeam1)] : [];
      }),
    });
    const clear = base.commands.filter((c) => c.type === "remove-player");
    const confirm = base.commands.filter((c) => c.type === "confirm-setup");
    const [first, ...rest] = [...clear, ...positions, ...confirm];
    return first
      ? { kind: "setup", label: "Explore a setup", commands: [first, ...rest] }
      : base;
  });
}

for (let i = Number(from); i < Number(from) + Number(count); i++) {
  const rng = createCoachRng(SEEDS + i);
  const sides = [rng.pick(variants), rng.pick(variants)];
  const seed = SEEDS + i;
  const [team1, team2] = sides.map((v, s) =>
    stabilizeIds(structuredClone(v.team), `team${String(s + 1)}`)
  );
  if (!team1 || !team2) throw new Error("No teams");
  const game = new HeadlessGame({
    seed,
    teams: [team1, team2],
    startingPhase: GamePhase.SETUP,
    progressionEnabled: false,
    format: { gameType, venue: venues[i % venues.length] ?? venues[0] },
  });
  const drives: Drive[] = [];
  const recording = await runMatch({
    seed,
    rosters: [team1.rosterName, team2.rosterName],
    coaches: [
      explorer(0, createCoachRng(seed * 2), drives),
      explorer(1, createCoachRng(seed * 2 + 1), drives),
    ],
    game,
    inducements: false,
    kickingTeamId: rng.next() < 0.5 ? team1.id : team2.id,
  });
  const { score } = recording.final;
  appendFileSync(
    file,
    JSON.stringify({
      i,
      rosters: recording.rosters,
      score,
      drives: driveResults(drives, score),
      findings: recording.findings.map((f) => `${f.kind}:${f.key}`),
    }) + "\n"
  );
}

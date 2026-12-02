import type { HeadlessGame } from "../../headless/HeadlessGame";
import { GameConfig } from "../../config/GameConfig";
import { type Player, PlayerStatus } from "../../types/Player";
import { activeLayout, activeRules } from "../../game/variants/activeMatch";
import { PITCH_LAYOUTS } from "../../game/variants/pitchLayouts";
import { bestBy } from "../../game/core/order";
import type { CoachRng } from "../rng";
import { readBoard } from "./board";
import { carrying, catching, throwing } from "./threatTargets";
import {
  GAME_PLANS,
  type GamePlan,
  type PlanFeatures,
  type Variety,
  drawClose,
} from "./gamePlans";

const TOP_HANDLERS = 2;
const LATE_TURNS = 2;
const SWITCH_MARGIN = 10;
const PHYSICAL_CAP = 1.5;
const AIR_PER_BOUNCE = 0.1;
const AIR_OVER_BARRICADES = 0.2;
const AIR_PER_EXTRA_COLUMN = 1 / 40;

const GONE: ReadonlySet<PlayerStatus> = new Set([
  PlayerStatus.INJURED,
  PlayerStatus.DEAD,
  PlayerStatus.REMOVED,
]);

interface Moment {
  half2: boolean;
  turn: number;
  scored: number;
  late: boolean;
}

export interface HeldPlan {
  plan: GamePlan;
  at: Moment;
  handlers: readonly string[];
}

const sum = (values: readonly number[]) =>
  values.reduce((total, value) => total + value, 0);

const mean = (values: readonly number[]) =>
  values.length === 0 ? 0 : sum(values) / values.length;

function momentOf(game: HeadlessGame, team: string): Moment {
  const gs = game.ctx.gameService;
  const state = gs.getState();
  const turn = gs.getTurnNumber(team);
  return {
    half2: state.turn.isHalf2,
    turn,
    scored:
      sum(Object.values(state.score)) + sum(Object.values(state.points ?? {})),
    late: GameConfig.TURNS_PER_HALF - turn <= LATE_TURNS,
  };
}

function available(game: HeadlessGame, team: string): Player[] {
  const players = game.ctx.gameService.getTeam(team)?.players ?? [];
  return players.filter((p) => !GONE.has(p.status));
}

function rivalPlayers(game: HeadlessGame, team: string): Player[] {
  return readBoard(game, team).rivals.flatMap((seat) =>
    available(game, seat.team.id)
  );
}

const handlersOf = (players: readonly Player[]) =>
  [...players].sort((a, b) => carrying(b) - carrying(a)).slice(0, TOP_HANDLERS);

function throwOf(players: readonly Player[]): number {
  let best = 0;
  for (const thrower of players) {
    const arm = throwing(thrower);
    for (const receiver of players)
      if (receiver.id !== thrower.id)
        best = Math.max(best, arm * catching(receiver));
  }
  return best;
}

function airTerrain(): number {
  const layout = activeLayout();
  const bounces = activeRules().ballBounces;
  const barricades = layout.barricades.length > 0 ? AIR_OVER_BARRICADES : 0;
  const longer = layout.cols - PITCH_LAYOUTS.stadium.cols;
  return (
    1 +
    (1 - bounces) * AIR_PER_BOUNCE +
    barricades +
    longer * AIR_PER_EXTRA_COLUMN
  );
}

function wideness(): number {
  const narrow = PITCH_LAYOUTS.street.rows;
  const open = PITCH_LAYOUTS.stadium.rows - narrow;
  return Math.min(1, Math.max(0, (activeLayout().rows - narrow) / open));
}

function physical(ours: readonly Player[], theirs: readonly Player[]): number {
  const st = (ps: readonly Player[]) => mean(ps.map((p) => p.stats.ST));
  const av = (ps: readonly Player[]) => mean(ps.map((p) => p.stats.AV));
  const edge = st(ours) - st(theirs) + (av(ours) - av(theirs)) / 2;
  return Math.min(PHYSICAL_CAP, Math.max(-PHYSICAL_CAP, edge));
}

function featuresOf(
  game: HeadlessGame,
  team: string,
  at: Moment
): PlanFeatures {
  const ours = available(game, team);
  const carry = sum(handlersOf(ours).map((p) => carrying(p))) / TOP_HANDLERS;
  const air = throwOf(ours) * airTerrain();
  const lead = readBoard(game, team).lead;
  return {
    runShare: carry + air > 0 ? carry / (carry + air) : 1 / 2,
    wide: wideness(),
    physical: physical(ours, rivalPlayers(game, team)),
    ahead: lead > 0,
    chasing: lead < 0 && at.late,
  };
}

function ratePlans(game: HeadlessGame, team: string) {
  const features = featuresOf(game, team, momentOf(game, team));
  return GAME_PLANS.map((plan) => ({ item: plan, score: plan.rate(features) }));
}

function triggered(game: HeadlessGame, team: string, held: HeldPlan): boolean {
  const at = momentOf(game, team);
  const left = new Set(available(game, team).map((p) => p.id));
  return (
    at.scored !== held.at.scored ||
    at.half2 !== held.at.half2 ||
    (at.late && !held.at.late) ||
    held.handlers.some((id) => !left.has(id))
  );
}

function kept(
  current: GamePlan,
  rated: ReturnType<typeof ratePlans>
): GamePlan {
  const best = bestBy(rated, (entry) => entry.score);
  const now = rated.find((entry) => entry.item === current)?.score;
  if (!best || now === undefined) return current;
  return best.score > now + SWITCH_MARGIN ? best.item : current;
}

interface LastingPlanArgs {
  game: HeadlessGame;
  team: string;
  held: HeldPlan | undefined;
  variety: Variety;
  rng: CoachRng;
}

export function lastingPlan({
  game,
  team,
  held,
  variety,
  rng,
}: LastingPlanArgs): HeldPlan {
  if (held && !triggered(game, team, held)) return held;
  const rated = ratePlans(game, team);
  return {
    plan: held ? kept(held.plan, rated) : drawClose(rated, variety.margin, rng),
    at: momentOf(game, team),
    handlers: handlersOf(available(game, team)).map((p) => p.id),
  };
}

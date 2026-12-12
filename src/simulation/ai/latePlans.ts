import { type FieldPlayer as Player } from "./board";
import { blockFaces } from "./wrestle";
import { type Player as RosterPlayer, hasTackleZone } from "../../types/Player";
import { SkillType, hasSkill } from "../../types/Skills";
import { playerValue } from "../../types/Team";
import { rushAllowance } from "../../game/skills/movement";
import { BlockValidator } from "../../game/validators/BlockValidator";
import { blockOdds, casualtyChance, d6, fallCasualtyChance } from "./chance";
import {
  type Board,
  type Square,
  carrierOf,
  carriesFor,
  firstBall,
  distance,
  toGoal,
} from "./board";
import { movesLeft } from "./routes";
import { memoOn, serialOf } from "./boardMemo";
import { GameConfig } from "../../config/GameConfig";
import { GamePhase } from "../../types/GameState";
import { activeRules } from "../../game/variants/activeMatch";
import { lastingWorth, lossScale, priceScale, squad } from "./playerWorth";
import { rushTarget } from "./routeRules";
import type { Route } from "./routes";
import type { Context } from "./activationContext";
import type { Available } from "./activations";

const validator = new BlockValidator();

export const nextTurnReach = (player: RosterPlayer) =>
  player.stats.MA + rushAllowance(player);

export function opponentCanScore(board: Board): boolean {
  const turns = board.opponentTurnsLeft;
  const ball = firstBall(board);
  if (turns === 0 || ball.kind === "none") return false;
  const goal = (player: Player, at: Square) => toGoal(board, at, player.teamId);
  if (ball.kind === "loose")
    return board.theirs.some(
      (p) =>
        distance(p.gridPosition, ball.at) + goal(p, ball.at) <=
        turns * nextTurnReach(p)
    );
  const { carrier } = ball;
  if (carrier.teamId === board.us) return true;
  const reach = turns * nextTurnReach(carrier);
  if (goal(carrier, ball.at) <= reach) return true;
  return board.theirs.some(
    (mate) =>
      mate.id !== carrier.id &&
      mate.teamId === carrier.teamId &&
      goal(mate, mate.gridPosition) <= turns * nextTurnReach(mate) &&
      distance(ball.at, mate.gridPosition) <= reach + handedOn(carrier)
  );
}

const handedOn = (carrier: Player) => (carrier.stats.PA > 0 ? 13 : 1);

interface Side {
  team: string;
  players: readonly Player[];
  ahead: number;
}

const stakes = memoOn<number>();

export const resultStake = (board: Board): number =>
  stakes(board, "result", () => stakeOf(board, board.lead));

export const scoreStake = (board: Board): number =>
  stakes(board, "score", () => stakeOf(board, 0));

function stakeOf(board: Board, lead: number): number {
  const [rival] = board.rivals;
  if (!rival || activeRules().format.result === "points") return 1;
  const ours = changeChance(board, {
    team: board.us,
    players: board.ours,
    ahead: lead,
  });
  const theirs = changeChance(board, {
    team: rival.team.id,
    players: board.theirs,
    ahead: -lead,
  });
  return 1 - (1 - ours) * (1 - theirs);
}

function changeChance(board: Board, side: Side): number {
  if (side.ahead > 0) return 0;
  const turns = turnsToPlay(board, side.team);
  if (side.players.length === 0) return nextDrives(board, side, turns);
  let chance = bestReach(board, side, {
    steps: (p) => scoringSteps(board, side.team, p),
    turns,
  });
  for (let more = 1; more < -side.ahead; more++)
    chance *= bestReach(board, side, {
      steps: () => board.goalScale,
      turns: turns - more,
    });
  return chance;
}

function nextDrives(board: Board, side: Side, turns: number): number {
  const drive = (left: number) =>
    left <= 0
      ? 0
      : Math.max(
          0,
          ...squad(board, side.team).map((p) =>
            reachChance(board, p, { left: board.goalScale, turns: left })
          )
        );
  let chance = drive(turns);
  for (let more = 1; more < -side.ahead; more++) chance *= drive(turns - more);
  return chance;
}

interface Reach {
  steps: (p: Player) => number;
  turns: number;
}

function bestReach(board: Board, side: Side, { steps, turns }: Reach): number {
  if (turns <= 0) return 0;
  return Math.max(
    0,
    ...side.players.map((p) => reachChance(board, p, { left: steps(p), turns }))
  );
}

function turnsToPlay(board: Board, team: string): number {
  const { gs } = board;
  const state = gs.getState();
  const half = GameConfig.TURNS_PER_HALF;
  const acting = state.phase === GamePhase.PLAY && state.turn.teamId === team;
  const left = Math.max(0, half - gs.getTurnNumber(team)) + Number(acting);
  return board.half2 ? left : left + half;
}

function scoringSteps(board: Board, team: string, p: Player): number {
  const ball = firstBall(board);
  if (ball.kind === "none") return board.goalScale;
  const viaBall =
    distance(p.gridPosition, ball.at) + toGoal(board, ball.at, team);
  if (ball.kind === "loose" || ball.carrier.teamId !== team) return viaBall;
  const thrown = nextTurnReach(ball.carrier) + handedOn(ball.carrier);
  return distance(ball.at, p.gridPosition) <= thrown
    ? toGoal(board, p.gridPosition, team)
    : viaBall;
}

export function canStillScore(board: Board, available: Available): boolean {
  const carrier = carrierOf(board);
  if (carrier?.teamId !== board.us)
    return scoreWithoutCarrier(board, available);
  const [normal, rushes] = available.has(carrier.id)
    ? movesLeft(board, carrier)
    : [0, 0];
  const carryReach = normal + rushes + board.turnsLeft * nextTurnReach(carrier);
  if (toGoal(board, carrier.gridPosition) <= carryReach) return true;
  return scoreByTransfer({ board, available, carrier, carryReach });
}

export const playerWorth = (c: Context, player: Player): number =>
  Math.max(1, playerValue(player) / 50_000) *
  (carriesFor(c.board, player.teamId) ? c.w.seasonInjury : 1);

export const injuryRiskValue = (c: Context, player: Player): number =>
  priceScale(c.w, player) * lossScale(c, player.teamId) +
  lastingWorth(c, player);

interface LateMoveValueArgs {
  c: Context;
  carrier: Player;
  route: Route;
  ordinary: number;
}

export function lateMoveValue({
  c,
  carrier,
  route,
  ordinary,
}: LateMoveValueArgs): number {
  if (c.goal === "protect" || c.board.turnsLeft === 0) return ordinary;
  if (
    c.board.turnsLeft !== 1 ||
    toGoal(c.board, carrier.gridPosition) <= nextTurnReach(carrier)
  )
    return ordinary;
  const left = toGoal(c.board, route.to);
  if (left > nextTurnReach(carrier)) return ordinary * c.w.lateProgress;
  const rushes = Math.max(0, left - carrier.stats.MA);
  return (
    ordinary +
    route.chance * rushChance(c.board, carrier) ** rushes * c.w.touchdown
  );
}

export function reachChance(
  board: Board,
  player: RosterPlayer,
  { left, turns }: { left: number; turns: number }
): number {
  const walked = turns * player.stats.MA;
  if (left <= walked) return 1;
  if (left > turns * nextTurnReach(player)) return 0;
  return rushChance(board, player) ** (left - walked);
}

export const scoresNextTurn = (board: Board, carrier: Player): number =>
  board.opponentTurnsLeft === 0 ? 0 : reachesGoal(board, carrier);

export function reachesGoal(board: Board, carrier: Player): number {
  const left = toGoal(board, carrier.gridPosition, carrier.teamId);
  return reachChance(board, carrier, { left, turns: 1 });
}

function rushChance(board: Board, player: RosterPlayer): number {
  return d6(rushTarget(board, player));
}

export function markRisk(c: Context, carrier: Player, at: Square): number {
  const { board } = c;
  const has = (s: SkillType) => hasSkill(carrier.skills, s);
  let marks = 0;
  for (const { opponent, hit } of adjacentBlocks(board, carrier, at)) {
    const theirs = (s: SkillType) => hasSkill(opponent.skills, s);

    const dodges = has(SkillType.DODGE) && !theirs(SkillType.TACKLE);
    const blocks = has(SkillType.BLOCK) && !theirs(SkillType.WRESTLE);
    const perDie = (1 + (dodges ? 0 : 1) + (blocks ? 0 : 1)) / 6;
    const down = hit.isUphill
      ? perDie ** hit.diceCount
      : 1 - (1 - perDie) ** hit.diceCount;
    marks += down / 0.5;
  }
  return marks;
}

const blitzersOn = (board: Board, at: Square) =>
  board.theirs.filter(
    (o) =>
      hasTackleZone(o) &&
      distance(o.gridPosition, at) > 1 &&
      distance(o.gridPosition, at) <= nextTurnReach(o) + 1
  );

function blitzDown(holder: Player): number {
  const has = (skill: SkillType) => Number(hasSkill(holder.skills, skill));
  return (3 - has(SkillType.DODGE) - has(SkillType.BLOCK)) / 6;
}

export function stripChance(c: Context, holder: Player, at: Square): number {
  const marked = Math.min(1, markRisk(c, holder, at) / 2);
  const blitz = blitzersOn(c.board, at).length > 0 ? blitzDown(holder) : 0;
  return 1 - (1 - marked) * (1 - blitz);
}

export function loneBlitzerStrip(
  c: Context,
  holder: Player,
  blitzer: Player
): number {
  const at = holder.gridPosition;
  const [only, ...more] = blitzersOn(c.board, at);
  if (only?.id !== blitzer.id || more.length > 0) return 0;
  return (1 - Math.min(1, markRisk(c, holder, at) / 2)) * blitzDown(holder);
}

const worstHits = memoOn<number>();

export function exposureCost(c: Context, player: Player, at: Square): number {
  const { board } = c;
  if (board.opponentTurnsLeft === 0) return 0;
  const worst = worstHits(
    board,
    `${String(serialOf(player))}|${String(at.x)},${String(at.y)}`,
    () => worstHit(board, player, at)
  );
  return worst * injuryRiskValue(c, player);
}

function worstHit(board: Board, player: Player, at: Square): number {
  let worst = 0;
  for (const { opponent, hit, moved } of adjacentBlocks(board, player, at)) {
    const odds = blockOdds({
      dice: hit.diceCount,
      attackerPicks: !hit.isUphill,
      reroll: 0,
      faces: blockFaces(board, {
        attacker: opponent,
        defender: moved,
        blitz: true,
      }),
    });
    worst = Math.max(worst, odds.knockdown * casualtyChance(opponent, moved));
  }
  return worst;
}

export function finalBallLoss(
  c: Context,
  at: Square,
  ballLoss: number
): number {
  const { board } = c;
  const canCollect = board.theirs.some(
    (opponent) =>
      hasTackleZone(opponent) &&
      distance(opponent.gridPosition, at) <= nextTurnReach(opponent)
  );
  const canReply = board.theirs.some((opponent) => {
    if (!hasTackleZone(opponent)) return false;
    const goal = toGoal(board, opponent.gridPosition, opponent.teamId);
    return goal <= nextTurnReach(opponent);
  });
  const concedingChangesResult = !board.half2 || board.lead >= 0;
  return board.opponentTurnsLeft > 0 &&
    canCollect &&
    canReply &&
    concedingChangesResult
    ? ballLoss
    : 0;
}

interface ScoringValueArgs {
  c: Context;
  chance: number;
  player: Player;
  ballLoss: number;
  fallChance?: number;

  held?: number;
}

export function scoringValue({
  c,
  chance,
  player,
  ballLoss,
  fallChance = 0,
  held = 0,
}: ScoringValueArgs): number {
  const lost = 1 - chance - held;
  if (c.board.turnsLeft > 0) {
    return (
      chance * c.w.touchdown - lost * (c.turnover + c.downed + ballLoss)
    );
  }
  const { board } = c;
  const at = carrierOf(board)?.gridPosition ?? player.gridPosition;
  const replyCost = finalBallLoss(c, at, ballLoss);
  const fallCasualty = fallCasualtyChance(player);
  const personalCost = carriesFor(board, player.teamId)
    ? fallChance * injuryRiskValue(c, player) * fallCasualty
    : 0;
  return chance * c.w.touchdown - lost * replyCost - personalCost;
}

function scoreWithoutCarrier(board: Board, available: Available): boolean {
  if (board.turnsLeft > 1) return true;
  const ball = firstBall(board);
  if (ball.kind === "none") return false;
  const at = ball.at;
  return board.ours.some((player) => {
    if (!available.has(player.id)) return false;
    const [normal, rushes] = movesLeft(board, player);
    return (
      distance(player.gridPosition, at) + toGoal(board, at) <=
      normal + rushes + board.turnsLeft * nextTurnReach(player)
    );
  });
}

function scoreByTransfer({
  board,
  available,
  carrier,
  carryReach,
}: {
  board: Board;
  available: Available;
  carrier: Player;
  carryReach: number;
}): boolean {
  const actions = available.get(carrier.id);
  const canPass = carrier.stats.PA > 0 && actions?.has("pass");
  const canHandoff = actions?.has("handoff");
  if (board.turnsLeft === 0 && !canPass && !canHandoff) return false;
  const transferReach =
    carryReach +
    ((board.turnsLeft > 0 ? carrier.stats.PA > 0 : canPass) ? 13 : 1);
  return board.ours.some((mate) => {
    if (mate.id === carrier.id) return false;
    const turns = board.turnsLeft + (available.has(mate.id) ? 1 : 0);
    return (
      toGoal(board, mate.gridPosition) <= turns * nextTurnReach(mate) &&
      distance(carrier.gridPosition, mate.gridPosition) <= transferReach
    );
  });
}

function* adjacentBlocks(board: Board, player: Player, at: Square) {
  const moved = { ...player, gridPosition: at };
  const everyone = board.everyone.map((p) => (p.id === player.id ? moved : p));
  for (const opponent of board.theirs) {
    if (!hasTackleZone(opponent) || distance(opponent.gridPosition, at) !== 1)
      continue;
    yield {
      opponent,
      moved,
      hit: validator.analyzeBlock({
        attacker: opponent,
        defender: moved,
        allPlayers: everyone,
        activeTeamId: opponent.teamId,
      }),
    };
  }
}

import { blockPools, expectedBlock } from "./blockStrength";
import {
  type Board,
  type FieldPlayer as Player,
  type Square,
  carrierOf,
  distance,
  firstBall,
  projectBoard,
} from "./board";
import { BlockValidator } from "../../game/validators/BlockValidator";
import {
  PlayerCondition,
  hasCondition,
  hasTackleZone,
} from "../../types/Player";
import { type Chance, d6, dodgeOut } from "./chance";
import { type BlockFaces, blockFaces, immovable } from "./wrestle";
import { loneBlitzerStrip, reachesGoal } from "./latePlans";
import { pace, reliability } from "./threatTargets";
import type { Context } from "./activationContext";
import type { Activation } from "./activations";
import { pushBackSquares } from "../../game/rules/jump";
import { pushLandingAt } from "../../game/rules/pitchSquares";

const validator = new BlockValidator();

const BITES = d6(3);

type Face = BlockFaces["push"];

const frees = (face: Face, moves: boolean): Face => ({
  ...face,
  knockdown: face.attackerDown ? 0 : Math.max(face.knockdown, Number(moves)),
});

function freeingFaces(faces: BlockFaces, movable: boolean): BlockFaces {
  return {
    pow: frees(faces.pow, false),
    "pow-dodge": frees(faces["pow-dodge"], movable),
    push: frees(faces.push, movable),
    "both-down": frees(faces["both-down"], false),
    skull: frees(faces.skull, false),
  };
}

interface Hit {
  down: Chance;
  free: Chance;
}

function hitOn(board: Board, chomper: Player, hitter: Player): Hit {
  const hit = validator.analyzeBlock({
    attacker: hitter,
    defender: chomper,
    allPlayers: board.everyone.map((p) => (p.id === chomper.id ? chomper : p)),
    activeTeamId: hitter.teamId,
  });
  const matchup = { attacker: hitter, defender: chomper, blitz: true };
  const faces = blockFaces(board, matchup);
  const pools = blockPools(matchup, hit);
  const odds = (movable: boolean) =>
    reliability(hitter) *
    expectedBlock({
      pools,
      reroll: 0,
      faces: freeingFaces(faces, movable),
    }).knockdown;
  return { down: odds(false), free: odds(!immovable(matchup)) };
}

function matesFree(board: Board, chomper: Player, target: Player): Chance {
  let best = 0;
  for (const mate of board.everyone)
    if (
      mate.id !== target.id &&
      mate.teamId === target.teamId &&
      hasTackleZone(mate) &&
      distance(mate.gridPosition, chomper.gridPosition) === 1
    )
      best = Math.max(best, hitOn(board, chomper, mate).free);
  return best;
}

interface Spot {
  target: Player;
  chomper: Player;
}

const markedAt = (board: Board, { target, chomper }: Spot, at: Square) =>
  board.everyone.some(
    (p) =>
      p.teamId !== target.teamId &&
      p.id !== chomper.id &&
      hasTackleZone(p) &&
      distance(p.gridPosition, at) === 1
  );

const escape = (target: Player, marked: boolean) =>
  marked ? dodgeOut(target) : 1;

function scoring(c: Context, target: Player): number {
  const { board, w } = c;
  const late = w.stopScore ** (board.opponentTurnsLeft - 1);
  return w.touchdown * late * reachesGoal(board, target);
}

function runWorth(c: Context, target: Player): number {
  const ball = firstBall(c.board);
  if (ball.kind === "carried" && ball.carrier.id === target.id)
    return c.w.carrierMarked * pace(target) + scoring(c, target);
  const theirs =
    ball.kind === "loose" ||
    (ball.kind === "carried" && ball.carrier.teamId === target.teamId);
  return theirs ? c.removal(target).scorer * scoring(c, target) : 0;
}

const blitzedFrom = (c: Context, target: Player, at: Square) =>
  runWorth(c, {
    ...target,
    gridPosition: at,
    stats: { ...target.stats, MA: target.stats.MA - 1 },
  });

function threatWorth(c: Context, target: Player): number {
  const carrier = carrierOf(c.board);
  if (carrier?.teamId !== c.board.us) return 0;
  return c.w.ballLoss * loneBlitzerStrip(c, carrier, target);
}

function blitzesFree(c: Context, spot: Spot): number {
  const { target, chomper } = spot;
  const { down, free } = hitOn(c.board, chomper, target);
  const own = target.gridPosition;
  const into = chomper.gridPosition;
  const stay =
    blitzedFrom(c, target, own) * escape(target, markedAt(c.board, spot, own));
  const follow = blitzedFrom(c, target, into);
  const intoDown = follow * escape(target, markedAt(c.board, spot, into));
  const intoPushed = follow * dodgeOut(target);
  return (
    down * Math.max(stay, intoDown) +
    (free - down) * Math.max(stay, intoPushed)
  );
}

function heldWorth(c: Context, spot: Spot): number {
  const { board } = c;
  const { target, chomper } = spot;
  if (board.opponentTurnsLeft === 0) return 0;
  if (distance(chomper.gridPosition, target.gridPosition) !== 1) return 0;
  const free = runWorth(c, target) + threatWorth(c, target);
  const others = markedAt(board, spot, target.gridPosition);
  const freedByMate =
    matesFree(board, chomper, target) * escape(target, others) * free;
  const broken = Math.max(blitzesFree(c, spot), freedByMate);
  return Math.max(0, dodgeOut(target) * free - broken);
}

export const pinWorth = (c: Context, chomper: Player, target: Player) =>
  hasCondition(target, PlayerCondition.CHOMPED)
    ? 0
    : BITES * heldWorth(c, { target, chomper });

function chomperOf(board: Board, target: Player): Player | undefined {
  const by = target.conditions?.find(
    (condition) => condition.type === PlayerCondition.CHOMPED
  )?.byPlayerId;
  return board.everyone.find((p) => p.id === by && hasTackleZone(p));
}

export function pinHold(board: Board, target: Player): Chance {
  const chomper = chomperOf(board, target);
  if (!chomper) return 0;
  const free = Math.max(
    hitOn(board, chomper, target).free,
    matesFree(board, chomper, target)
  );
  return 1 - free;
}

interface Pin {
  chomper: Player;
  held: number;
}

function pinOn(c: Context, target: Player): Pin | null {
  const chomper = chomperOf(c.board, target);
  return chomper ? { chomper, held: heldWorth(c, { target, chomper }) } : null;
}

const keeps = (pin: Pin, from: Square, square: Square) =>
  pushLandingAt(from, square) !== "pitch" ||
  distance(pin.chomper.gridPosition, square) === 1;

export function pinKept(
  board: Board,
  target: Player,
  price: () => Context
): (square: Square) => number {
  const chomper = chomperOf(board, target);
  if (!chomper) return () => 0;
  const pin = { chomper, held: heldWorth(price(), { target, chomper }) };
  return (square) => (keeps(pin, target.gridPosition, square) ? pin.held : 0);
}

export function pinBroken(c: Context, from: Square, target: Player): number {
  const pin = pinOn(c, target);
  if (!pin) return 0;
  const at = target.gridPosition;
  const kept = pushBackSquares(from, at).some((s) => keeps(pin, at, s));
  return kept ? 0 : pin.held;
}

const heldOn = (c: Context, target: Player) => pinOn(c, target)?.held ?? 0;

function pinMoved(c: Context, plan: Activation, pinned: readonly Player[]) {
  const { intent } = plan;
  const to = "route" in intent ? intent.route?.to : undefined;
  if (!to) return plan;
  const after = {
    ...c,
    board: projectBoard(c.board, [{ player: plan.player, at: to }]),
  };
  let change = 0;
  for (const target of pinned)
    if (!("target" in intent) || intent.target.id !== target.id)
      change += heldOn(after, target) - heldOn(c, target);
  return change === 0 ? plan : { ...plan, value: plan.value + change };
}

export function withPinMoves(c: Context, plans: Activation[]): Activation[] {
  const pinned = c.board.theirs.filter((target) =>
    hasCondition(target, PlayerCondition.CHOMPED)
  );
  if (pinned.length === 0) return plans;
  return plans.map((plan) => pinMoved(c, plan, pinned));
}

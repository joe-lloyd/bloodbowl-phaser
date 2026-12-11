import {
  type Board,
  type FieldPlayer as Player,
  type Square,
  carrierOf,
  distance,
  firstBall,
} from "./board";
import { BlockValidator } from "../../game/validators/BlockValidator";
import {
  PlayerCondition,
  hasCondition,
  hasTackleZone,
} from "../../types/Player";
import { type Chance, blockOdds, d6, dodgeOut } from "./chance";
import { type BlockFaces, blockFaces, immovable } from "./wrestle";
import { loneBlitzerStrip, reachesGoal } from "./latePlans";
import { pace } from "./threatTargets";
import type { Context } from "./activationContext";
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

function freedBy(board: Board, chomper: Player, opponent: Player): Chance {
  const hit = validator.analyzeBlock({
    attacker: opponent,
    defender: chomper,
    allPlayers: board.everyone.map((p) => (p.id === chomper.id ? chomper : p)),
    activeTeamId: opponent.teamId,
  });
  const matchup = { attacker: opponent, defender: chomper, blitz: true };
  return blockOdds({
    dice: hit.diceCount,
    attackerPicks: !hit.isUphill,
    reroll: 0,
    faces: freeingFaces(blockFaces(board, matchup), !immovable(matchup)),
  }).knockdown;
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
      best = Math.max(best, freedBy(board, chomper, mate));
  return best;
}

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

function threatWorth(c: Context, target: Player): number {
  const carrier = carrierOf(c.board);
  if (carrier?.teamId !== c.board.us) return 0;
  return c.w.ballLoss * loneBlitzerStrip(c, carrier, target);
}

interface Frees {
  self: Chance;
  mates: Chance;
}

const freesOf = (board: Board, chomper: Player, target: Player): Frees => ({
  self: freedBy(board, chomper, target),
  mates: matesFree(board, chomper, target),
});

const stuck = ({ self, mates }: Frees) => 1 - Math.max(self, mates);

function heldWorth(c: Context, chomper: Player, target: Player): number {
  if (c.board.opponentTurnsLeft === 0) return 0;
  const frees = freesOf(c.board, chomper, target);
  const run = stuck(frees) * runWorth(c, target);
  const held = (1 - frees.mates) * threatWorth(c, target) + run;
  return dodgeOut(target) * held;
}

export const pinWorth = (c: Context, chomper: Player, target: Player) =>
  hasCondition(target, PlayerCondition.CHOMPED)
    ? 0
    : BITES * heldWorth(c, chomper, target);

interface Pin {
  chomper: Player;
  held: number;
}

function chomperOf(board: Board, target: Player): Player | undefined {
  const by = target.conditions?.find(
    (condition) => condition.type === PlayerCondition.CHOMPED
  )?.byPlayerId;
  return board.everyone.find((p) => p.id === by && hasTackleZone(p));
}

export function pinHold(board: Board, target: Player): Chance {
  const chomper = chomperOf(board, target);
  return chomper ? stuck(freesOf(board, chomper, target)) : 0;
}

function pinOn(c: Context, target: Player): Pin | null {
  const chomper = chomperOf(c.board, target);
  return chomper ? { chomper, held: heldWorth(c, chomper, target) } : null;
}

const keeps = (pin: Pin, from: Square, square: Square) =>
  pushLandingAt(from, square) !== "pitch" ||
  distance(pin.chomper.gridPosition, square) === 1;

export function pinKept(
  c: Context,
  target: Player
): (square: Square) => number {
  const pin = pinOn(c, target);
  if (!pin) return () => 0;
  return (square) => (keeps(pin, target.gridPosition, square) ? pin.held : 0);
}

export function pinBroken(c: Context, from: Square, target: Player): number {
  const pin = pinOn(c, target);
  if (!pin) return 0;
  const at = target.gridPosition;
  const kept = pushBackSquares(from, at).some((s) => keeps(pin, at, s));
  return kept ? 0 : pin.held;
}

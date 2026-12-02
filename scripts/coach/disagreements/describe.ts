import { type Activation } from "../../../src/simulation/ai/activations";
import { type Board, firstBall, pitchHeight, pitchWidth, type Square, toGoal } from "../../../src/simulation/ai/board";
import { type ActionType } from "../../../src/types/gameEvents/match";
import { type Player, PlayerStatus } from "../../../src/types/Player";
import { hasSkill, SkillType } from "../../../src/types/Skills";

export const ACTION_KINDS = ["move", "block", "blitz", "pick-up", "pass", "hand-off", "foul", "special"] as const;
export type ActionKind = (typeof ACTION_KINDS)[number];

const KIND_OF_ACTION: Readonly<Record<ActionType, ActionKind>> = {
  move: "move",
  block: "block",
  multipleBlock: "block",
  blitz: "blitz",
  pass: "pass",
  handoff: "hand-off",
  foul: "foul",
  secureBall: "pick-up",
  punt: "special",
  throwTeamMate: "special",
  special: "special",
  stab: "special",
  breatheFire: "special",
  vomit: "special",
  gaze: "special",
  chomp: "special",
  chainsaw: "special",
  throwBomb: "special",
  ballAndChain: "special",
  forgoe: "special",
};

export const kindOf = (plan: Activation): ActionKind =>
  plan.intent.kind === "pickup" ? "pick-up" : KIND_OF_ACTION[plan.action];

function aimOf(plan: Activation): Square | null {
  const { intent } = plan;
  if ("target" in intent) return intent.target.gridPosition;
  if ("to" in intent) return intent.to.gridPosition;
  if ("aim" in intent) return intent.aim;
  if ("route" in intent) return intent.route.to;
  return null;
}

export interface Choice {
  kind: ActionKind;
  intent: string;
  price: number;
  rolls: string[];
  carrier: boolean;
  from: Square;
  aim: Square | null;
}

export function choiceOf(board: Board, plan: Activation): Choice {
  const ball = firstBall(board);
  return {
    kind: kindOf(plan),
    intent: plan.intent.kind,
    price: plan.value,
    rolls: plan.rolls.map((roll) => `${roll.kind} ${String(roll.target)}+`),
    carrier: ball.kind === "carried" && ball.carrier.id === plan.player.id,
    from: plan.player.gridPosition,
    aim: aimOf(plan),
  };
}

export interface TeamFeatures {
  meanMA: number;
  meanST: number;
  meanAV: number;
  dodgeShare: number;
  bigGuys: number;
  passer: boolean;
  stuntyShare: number;
}

function teamFeatures(players: readonly Player[]): TeamFeatures {
  const count = Math.max(1, players.length);
  const mean = (stat: "MA" | "ST" | "AV") => players.reduce((sum, p) => sum + p.stats[stat], 0) / count;
  const share = (skill: SkillType) => players.filter((p) => hasSkill(p.skills, skill)).length / count;
  return {
    meanMA: mean("MA"),
    meanST: mean("ST"),
    meanAV: mean("AV"),
    dodgeShare: share(SkillType.DODGE),
    bigGuys: players.filter((p) => p.stats.ST >= 5).length,
    passer: players.some((p) => (p.stats.PA > 0 && p.stats.PA <= 3) || hasSkill(p.skills, SkillType.PASS)),
    stuntyShare: share(SkillType.STUNTY),
  };
}

export type BallState = "ours" | "theirs" | "loose" | "none";

export interface Situation {
  ball: BallState;
  carrierToGoal: number | null;
  lead: number;
  half: 1 | 2;
  turnsLeft: number;
  rerolls: number;
  acted: number;
  toAct: number;
  team: TeamFeatures;
}

function ballState(board: Board): BallState {
  const ball = firstBall(board);
  if (ball.kind !== "carried") return ball.kind;
  return ball.carrier.teamId === board.us ? "ours" : "theirs";
}

function carrierToGoal(board: Board): number | null {
  const ball = firstBall(board);
  return ball.kind === "carried" ? toGoal(board, ball.at, ball.carrier.teamId) : null;
}

export function situationOf(board: Board, toAct: number): Situation {
  const state = board.gs.getState();
  return {
    ball: ballState(board),
    carrierToGoal: carrierToGoal(board),
    lead: board.lead,
    half: board.half2 ? 2 : 1,
    turnsLeft: board.turnsLeft,
    rerolls: board.rerolls,
    acted: state.turn.activatedPlayerIds.size,
    toAct,
    team: teamFeatures(board.gs.getTeam(board.us)?.players ?? []),
  };
}

export interface Piece {
  x: number;
  y: number;
  ours: boolean;
  down: boolean;
}

export interface Drawing {
  cols: number;
  rows: number;
  pieces: Piece[];
  ball: Square | null;
  attacksRight: boolean;
}

export function drawingOf(board: Board): Drawing {
  const ball = firstBall(board);
  const sample = board.ours[0]?.gridPosition;
  const right = sample ? toGoal(board, { x: sample.x + 1, y: sample.y }) < toGoal(board, sample) : true;
  return {
    cols: pitchWidth(),
    rows: pitchHeight(),
    pieces: board.everyone.map((p) => ({
      x: p.gridPosition.x,
      y: p.gridPosition.y,
      ours: p.teamId === board.us,
      down: p.status !== PlayerStatus.ACTIVE,
    })),
    ball: ball.kind === "none" ? null : ball.at,
    attacksRight: right,
  };
}

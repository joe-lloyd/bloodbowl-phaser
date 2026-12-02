import { GameConfig } from "../../config/GameConfig";
import { teamRerollsLeft } from "../../game/teamRerolls";
import { PlayerStatus } from "../../types/Player";
import { SkillType, hasSkill } from "../../types/Skills";
import {
  type Board,
  type FieldPlayer,
  type Square,
  distance,
  firstBall,
  key,
  neighbours,
  sidelineGap,
  standing,
  toGoal,
} from "./board";
import { FEATURES, features } from "./evaluate";

export const REPLY_FEATURES = [
  "oppLastTurn",
  "ourTurnsAfter",
  "downOurs",
  "downTheirs",
  "rerollsTheirsNow",
  "ballOurs",
  "ballTheirs",
  "ballLoose",
  "carrierToGoal",
  "carrierMA",
  "carrierAV",
  "carrierST",
  "carrierSafeHands",
  "carrierBlockDodge",
  "carrierMarks",
  "carrierCover",
  "carrierOpen",
  "carrierSideline",
  "carrierScoresNext",
  "threats",
  "threatsFree",
  "threatsStrip",
  "threatNearest",
  "threatTopST",
  "rivalToGoal",
  "rivalCanScore",
  "rivalCanRush",
  "rivalMarked",
  "rivalScreen",
  "looseTheirReach",
  "looseOurNearest",
  "looseTheirNearest",
  "teamTheirST",
  "teamTheirMA",
  "teamTheirBlock",
  "teamOurAV",
  "typeStreet",
  "typeGutter",
  "typeBeach",
  "typeFourSeats",
] as const;

type ReplyFeature = (typeof REPLY_FEATURES)[number];
type Values = Partial<Record<ReplyFeature, number>>;

const RUSHES = 2;
const STAND_UP = 3;
const FAR = 12;

const isDown = (p: FieldPlayer) =>
  p.status === PlayerStatus.PRONE || p.status === PlayerStatus.STUNNED;

const mean = (players: readonly FieldPlayer[], of: (p: FieldPlayer) => number) =>
  players.length > 0 ? players.reduce((sum, p) => sum + of(p), 0) / players.length : 0;

function reachOf(p: FieldPlayer): number {
  if (p.status === PlayerStatus.ACTIVE) return p.stats.MA + RUSHES;
  if (p.status === PlayerStatus.PRONE) return p.stats.MA - STAND_UP + RUSHES;
  return -1;
}

const reaches = (p: FieldPlayer, at: Square) =>
  distance(p.gridPosition, at) - 1 <= reachOf(p);

function markedBy(board: Board, p: FieldPlayer): boolean {
  return board.ours.some(
    (o) => standing(o) && distance(o.gridPosition, p.gridPosition) === 1
  );
}

function threatValues(board: Board, carrier: FieldPlayer): Values {
  const at = carrier.gridPosition;
  const threats = board.theirs.filter((p) => reaches(p, at));
  const nearest = Math.min(
    FAR,
    ...board.theirs.filter(standing).map((p) => distance(p.gridPosition, at))
  );
  return {
    threats: threats.length,
    threatsFree: threats.filter((p) => !markedBy(board, p)).length,
    threatsStrip: threats.filter(
      (p) =>
        hasSkill(p.skills, SkillType.STRIP_BALL) ||
        hasSkill(p.skills, SkillType.TACKLE)
    ).length,
    threatNearest: nearest / FAR,
    threatTopST: Math.max(0, ...threats.map((p) => p.stats.ST)) - carrier.stats.ST,
  };
}

function ourCarrierValues(board: Board, carrier: FieldPlayer): Values {
  const at = carrier.gridPosition;
  const around = neighbours(at);
  const dist = toGoal(board, at);
  return {
    ballOurs: 1,
    carrierToGoal: dist / board.goalScale,
    carrierMA: carrier.stats.MA,
    carrierAV: carrier.stats.AV,
    carrierST: carrier.stats.ST,
    carrierSafeHands: hasSkill(carrier.skills, SkillType.SURE_HANDS) ? 1 : 0,
    carrierBlockDodge:
      (hasSkill(carrier.skills, SkillType.BLOCK) ? 1 : 0) +
      (hasSkill(carrier.skills, SkillType.DODGE) ? 1 : 0),
    carrierMarks: board.marks.getUint8(key(at)),
    carrierCover: around.filter((s) => {
      const p = board.occupant[key(s)];
      return p !== undefined && p.teamId === board.us && standing(p);
    }).length,
    carrierOpen: around.filter((s) => board.occupant[key(s)] === undefined)
      .length,
    carrierSideline: sidelineGap(board, at) === 0 ? 1 : 0,
    carrierScoresNext: dist <= carrier.stats.MA + RUSHES ? 1 : 0,
    ...threatValues(board, carrier),
  };
}

function rivalCarrierValues(board: Board, carrier: FieldPlayer): Values {
  const at = carrier.gridPosition;
  const dist = toGoal(board, at, carrier.teamId);
  return {
    ballTheirs: 1,
    rivalToGoal: dist / board.goalScale,
    rivalCanScore: dist <= carrier.stats.MA ? 1 : 0,
    rivalCanRush: dist <= carrier.stats.MA + RUSHES ? 1 : 0,
    rivalMarked: markedBy(board, carrier) ? 1 : 0,
    rivalScreen: board.ours.filter(
      (p) =>
        standing(p) && toGoal(board, p.gridPosition, carrier.teamId) < dist
    ).length,
  };
}

function looseValues(board: Board, at: Square): Values {
  const nearest = (players: readonly FieldPlayer[]) =>
    Math.min(FAR, ...players.filter(standing).map((p) => distance(p.gridPosition, at)));
  return {
    ballLoose: 1,
    looseTheirReach: board.theirs.filter((p) => reaches(p, at)).length,
    looseOurNearest: nearest(board.ours) / FAR,
    looseTheirNearest: nearest(board.theirs) / FAR,
  };
}

function ballValues(board: Board): Values {
  const ball = firstBall(board);
  if (ball.kind === "loose") return looseValues(board, ball.at);
  if (ball.kind === "none") return {};
  if (ball.carrier.teamId === board.us)
    return ourCarrierValues(board, ball.carrier);
  return rivalCarrierValues(board, ball.carrier);
}

function turnValues(board: Board): Values {
  const gs = board.gs;
  const ourTurn = gs.getTurnNumber(board.us);
  const rivalTurn = Math.max(
    ...board.rivals.map(({ team }) => gs.getTurnNumber(team.id))
  );
  const state = gs.getState();
  return {
    oppLastTurn: rivalTurn >= GameConfig.TURNS_PER_HALF ? 1 : 0,
    ourTurnsAfter:
      Math.max(0, GameConfig.TURNS_PER_HALF - ourTurn) / GameConfig.TURNS_PER_HALF,
    rerollsTheirsNow: Math.max(
      ...board.rivals.map(({ team }) => teamRerollsLeft(state, team))
    ),
  };
}

function typeValues(board: Board): Values {
  const type = board.gs.getState().gameType;
  return {
    typeStreet: type === "street-bowl" ? 1 : 0,
    typeGutter: type === "gutter-bowl" ? 1 : 0,
    typeBeach: type === "beach-bowl" ? 1 : 0,
    typeFourSeats: board.rivals.length > 1 ? 1 : 0,
  };
}

function teamValues(board: Board): Values {
  return {
    downOurs: board.ours.filter((p) => isDown(p)).length,
    downTheirs: board.theirs.filter((p) => isDown(p)).length / board.rivals.length,
    teamTheirST: mean(board.theirs, (p) => p.stats.ST),
    teamTheirMA: mean(board.theirs, (p) => p.stats.MA),
    teamTheirBlock: mean(board.theirs, (p) =>
      hasSkill(p.skills, SkillType.BLOCK) ? 1 : 0
    ),
    teamOurAV: mean(board.ours, (p) => p.stats.AV),
  };
}

export const REPLY_INPUTS = [...FEATURES, ...REPLY_FEATURES] as const;

export function replyInputs(board: Board): number[] {
  const base = features(board);
  const extra: Values = {
    ...turnValues(board),
    ...typeValues(board),
    ...teamValues(board),
    ...ballValues(board),
  };
  return [
    ...FEATURES.map((name) => base[name]),
    ...REPLY_FEATURES.map((name) => extra[name] ?? 0),
  ];
}

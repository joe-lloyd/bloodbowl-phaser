import { hasSkillInEffect } from "../../game/skills/skillInEffect";
import { matchesKeyword } from "../../game/skills/rules/keywords";
import { type Player, PlayerCondition, hasCondition } from "../../types/Player";
import { SkillType, hasSkill } from "../../types/Skills";
import {
  type BlockResultType,
  BlockResolutionService,
} from "../../services/BlockResolutionService";
import { type Board, type Square, carrierOf, key, neighbours } from "./board";
import { pushBackSquares } from "../../game/rules/jump";
import {
  type PushLanding,
  isOpenPushSquare,
  pushLandingAt,
} from "../../game/rules/pitchSquares";

const has = (p: Player, skill: SkillType) => hasSkill(p.skills, skill);

function bothDownRank(attackerBlock: boolean, defenderBlock: boolean): number {
  if (attackerBlock && !defenderBlock) return 4;
  if (attackerBlock) return 2.5;
  return defenderBlock ? 0.5 : 1;
}

function wrestleValue(
  board: Board,
  attacker: Player,
  defender: Player
): number {
  const carrier = carrierOf(board)?.id;
  if (carrier === attacker.id) return 0;
  return carrier === defender.id ? 4.5 : 2;
}

function hungry(board: Board, attacker: Player): boolean {
  const active = board.gs.getState().activePlayer;
  return active?.id === attacker.id && !!active.bloodlustUnsated;
}

export function takesWrestle(
  board: Board,
  attacker: Player,
  defender: Player
): boolean {
  const aBlock = has(attacker, SkillType.BLOCK);
  const dBlock = hasSkillInEffect(defender, SkillType.BLOCK);
  return (
    has(attacker, SkillType.WRESTLE) &&
    (!aBlock || dBlock) &&
    !(aBlock && hungry(board, attacker)) &&
    wrestleValue(board, attacker, defender) > bothDownRank(aBlock, dBlock)
  );
}

export function defenderWrestles(attacker: Player, defender: Player): boolean {
  return (
    has(defender, SkillType.WRESTLE) &&
    !hasCondition(defender, PlayerCondition.DISTRACTED) &&
    has(attacker, SkillType.BLOCK) &&
    !hasSkillInEffect(defender, SkillType.BLOCK)
  );
}

interface BlockFace {
  rank: number;
  knockdown: number;
  attackerDown: boolean;
  strip?: number;
  rerollSkull?: boolean;
}

export type BlockFaces = Record<BlockResultType, BlockFace>;

export interface Matchup {
  attacker: Player;
  defender: Player;
  blitz?: boolean;
  attackerAt?: Square;
  defenderAt?: Square;
}

export function stripsOnPush(matchup: Matchup): boolean {
  const { attacker, defender } = matchup;
  return (
    has(attacker, SkillType.STRIP_BALL) &&
    !hasSkillInEffect(defender, SkillType.SURE_HANDS) &&
    !hasSkillInEffect(defender, SkillType.MONSTROUS_MOUTH) &&
    !immovable(matchup)
  );
}

export function hates({ attacker, defender }: Matchup): boolean {
  const skill = attacker.skills.find((s) => s.type === SkillType.HATRED);
  return skill !== undefined && matchesKeyword(defender, skill.parameter);
}

export function blockFaces(board: Board, matchup: Matchup): BlockFaces {
  const { attacker, defender } = matchup;
  const dodges =
    hasSkillInEffect(defender, SkillType.DODGE) &&
    !has(attacker, SkillType.TACKLE);
  const pushed = pushFace(pinnedLanding(board, matchup));
  if (stripsOnPush(matchup) && carrierOf(board)?.id === defender.id)
    pushed.strip = 1 - pushed.knockdown;
  return {
    pow: { rank: 5, knockdown: 1, attackerDown: false },
    "pow-dodge": dodges
      ? pushed
      : { rank: 4.5, knockdown: 1, attackerDown: false },
    push: pushed,
    "both-down": bothDownFace(board, matchup, pushed),
    skull: {
      rank: 0,
      knockdown: 0,
      attackerDown: true,
      rerollSkull: hates(matchup),
    },
  };
}

function friendlyRank(face: BlockFace): number {
  if (face.attackerDown) return 0;
  return face.knockdown > 0 ? 1 : 2;
}

const spareFace = (face: BlockFace): BlockFace => ({
  rank: friendlyRank(face),
  knockdown: face.knockdown,
  attackerDown: face.attackerDown || face.knockdown > 0,
});

export function chooserFaces(board: Board, matchup: Matchup): BlockFaces {
  const faces = blockFaces(board, matchup);
  if (matchup.attacker.teamId !== matchup.defender.teamId) return faces;
  return {
    pow: spareFace(faces.pow),
    "pow-dodge": spareFace(faces["pow-dodge"]),
    push: spareFace(faces.push),
    "both-down": spareFace(faces["both-down"]),
    skull: spareFace(faces.skull),
  };
}

function bothDownFace(
  board: Board,
  { attacker, defender, blitz }: Matchup,
  pushed: BlockFace
): BlockFace {
  const juggernaut = !!blitz && has(attacker, SkillType.JUGGERNAUT);
  const wrestled =
    takesWrestle(board, attacker, defender) ||
    (!juggernaut && defenderWrestles(attacker, defender));
  if (wrestled) {
    const value = wrestleValue(board, attacker, defender);
    const fallsHungry = hungry(board, attacker);
    return {
      rank: fallsHungry ? value - 0.1 : value,
      knockdown: 1,
      attackerDown: value === 0 || fallsHungry,
    };
  }
  if (juggernaut) return pushed;
  const aBlock = has(attacker, SkillType.BLOCK);
  const dBlock = hasSkillInEffect(defender, SkillType.BLOCK);
  return {
    rank: bothDownRank(aBlock, dBlock),
    knockdown: Number(!dBlock),
    attackerDown: !aBlock,
  };
}

type Pinned = Exclude<PushLanding, "pitch">;

const WALL_FALL = 1 / 2;

function pushFace(pinned: Pinned | null): BlockFace {
  if (pinned === null) return { rank: 3, knockdown: 0, attackerDown: false };
  if (pinned === "wall")
    return { rank: 3.5, knockdown: WALL_FALL, attackerDown: false };
  return { rank: 4.4, knockdown: 1, attackerDown: false };
}

function taken(
  board: Board,
  { attacker, attackerAt }: Matchup,
  square: Square
): boolean {
  const at = attackerAt ?? attacker.gridPosition;
  if (at?.x === square.x && at.y === square.y) return true;
  const there = board.occupant[key(square)];
  return !!there && there.id !== attacker.id;
}

function anySquareOpen(board: Board, matchup: Matchup): boolean {
  const { attacker, defender, blitz } = matchup;
  const { from } = squaresOf(matchup);
  if (!from) return false;
  const grabber = has(attacker, SkillType.GRAB);
  const sidesteps =
    has(defender, SkillType.SIDESTEP) &&
    !hasCondition(defender, PlayerCondition.DISTRACTED) &&
    !grabber;
  const grabs = grabber && !blitz;
  const widened = sidesteps || grabs;
  return (
    widened &&
    neighbours(from).some(
      (square) =>
        isOpenPushSquare(from, square) && !taken(board, matchup, square)
    )
  );
}

export function immovable({ attacker, defender, blitz }: Matchup): boolean {
  if (hasCondition(defender, PlayerCondition.ROOTED)) return true;
  const juggernaut = !!blitz && has(attacker, SkillType.JUGGERNAUT);
  const distracted = hasCondition(defender, PlayerCondition.DISTRACTED);
  return has(defender, SkillType.STAND_FIRM) && !juggernaut && !distracted;
}

const squaresOf = ({
  attacker,
  defender,
  attackerAt: by = attacker.gridPosition,
  defenderAt: from = defender.gridPosition,
}: Matchup) => ({ by, from });

function pinnedLanding(board: Board, matchup: Matchup): Pinned | null {
  const { by, from } = squaresOf(matchup);
  if (!from || !by || immovable(matchup)) return null;
  if (anySquareOpen(board, matchup)) return null;
  let landing: Pinned | null = null;
  for (const square of pushBackSquares(by, from)) {
    const kind = pushLandingAt(from, square);
    if (kind === "pitch") {
      if (!taken(board, matchup, square)) return null;
    } else if (landing === null || landing === "wall") landing = kind;
  }
  return landing;
}

export const DIE_FACES = [1, 2, 3, 4, 5, 6].map(
  (roll) => BlockResolutionService.mapRollToResult(roll).type
);

interface Roll {
  types: BlockResultType[];
  weight: number;
}

const rolls = new Map<number, Roll[]>();

export function diceOutcomes(dice: number, faces: BlockFaces): readonly Roll[] {
  const hatred = faces.skull.rerollSkull;
  const count = Math.max(1, dice);
  const id = hatred ? -count : count;
  const known = rolls.get(id);
  if (known) return known;
  let outcomes: BlockResultType[][] = [[]];
  for (let i = 0; i < count; i++)
    outcomes = outcomes.flatMap((rolled) =>
      DIE_FACES.map((face) => [...rolled, face])
    );
  const weight = 1 / outcomes.length;
  const result = outcomes.flatMap((types) => {
    const index = hatred ? types.indexOf("skull") : -1;
    if (index < 0) return { types, weight };
    return DIE_FACES.map((face) => ({
      types: types.map((type, i) => (i === index ? face : type)),
      weight: weight / DIE_FACES.length,
    }));
  });
  rolls.set(id, result);
  return result;
}

export function keptType(
  types: readonly BlockResultType[],
  rank: (type: BlockResultType) => number,
  attackerPicks: boolean
): BlockResultType | null {
  let kept: BlockResultType | null = null;
  for (const type of types) {
    const better = attackerPicks
      ? kept === null || rank(type) > rank(kept)
      : kept === null || rank(type) < rank(kept);
    if (better) kept = type;
  }
  return kept;
}

export function pickedFaceOdds(
  faces: BlockFaces,
  dice: number,
  attackerPicks: boolean
) {
  const rank = (type: BlockResultType) => faces[type].rank;
  const odds = { knockdown: 0, strip: 0, attackerDown: 0, both: 0 };
  for (const { types, weight } of diceOutcomes(dice, faces)) {
    const kept = keptType(types, rank, attackerPicks);
    if (!kept) continue;
    const chosen = faces[kept];
    odds.knockdown += weight * chosen.knockdown;
    odds.strip += weight * (chosen.strip ?? 0);
    if (!chosen.attackerDown) continue;
    odds.attackerDown += weight;
    odds.both += weight * chosen.knockdown;
  }
  return odds;
}

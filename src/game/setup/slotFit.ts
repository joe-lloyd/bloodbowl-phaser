import { type Frame, spotOf, wideZoneOf } from "../rules/frames";
import type { Square } from "../variants/pitchLayouts";
import type { DeploymentRole, FormationPosition } from "../../types/SetupTypes";
import type { Player } from "../../types/Player";
import { playerValue } from "../../types/Team";
import { SkillType, hasSkill } from "../../types/Skills";

const BIG_GUY_STRENGTH = 5;

const STANDING = {
  bigGuyBack: 0.5,
  slowBack: 0.15,
  bigGuyPerLaneOffCentre: 0.8,
  strengthPerLaneOffCentre: 0.02,
  kickingWide: 1.5,
  kickingTouchline: 3,
  kickingExposed: 4,
} as const;

const SHELTERED_DEPTH = 2;
const WORTH_SHELTERING = 0.3;
const LINEMAN_VALUE = 50_000;
const FULLY_ARMOURED = 11;
const STEADYING = [
  SkillType.BLOCK,
  SkillType.DODGE,
  SkillType.STAND_FIRM,
] as const;

const AVERAGE_PACE = 6;
const CENTRE_LANE = 1;
const GOLD_PER_POINT = 20_000;

type SkillTaste = readonly (readonly [number, readonly SkillType[]])[];

interface Taste {
  readonly pace: number;
  readonly strength: number;
  readonly agility: number;
  readonly armour: number;
  readonly skills: SkillTaste;
}

const UNRELIABLE = [
  SkillType.REALLY_STUPID,
  SkillType.BONE_HEAD,
  SkillType.TAKE_ROOT,
  SkillType.ANIMAL_SAVAGERY,
  SkillType.UNCHANNELLED_FURY,
] as const;

const TACKLERS = [SkillType.TACKLE, SkillType.DIVING_TACKLE] as const;

const RECEIVING: Record<DeploymentRole, Taste> = {
  line: {
    pace: 0,
    strength: 0.75,
    agility: 0,
    armour: 0.25,
    skills: [
      [0.5, [SkillType.BLOCK, SkillType.GUARD]],
      [0.25, [SkillType.STAND_FIRM, SkillType.MIGHTY_BLOW]],
      [-0.75, [SkillType.SURE_HANDS, SkillType.CATCH]],
    ],
  },
  support: {
    pace: 0.25,
    strength: 0.5,
    agility: 0,
    armour: 0,
    skills: [
      [0.5, [SkillType.BLOCK]],
      [0.25, [SkillType.GUARD, SkillType.DODGE]],
    ],
  },
  flank: {
    pace: 0.5,
    strength: 0,
    agility: 0.5,
    armour: 0,
    skills: [
      [0.75, [SkillType.CATCH]],
      [0.25, [SkillType.SPRINT, SkillType.SURE_FEET, SkillType.DODGE]],
      [-2.5, [SkillType.NO_BALL]],
      [-1, UNRELIABLE],
    ],
  },
  deep: {
    pace: 0.25,
    strength: 0,
    agility: 0.5,
    armour: 0,
    skills: [
      [1.25, [SkillType.SURE_HANDS]],
      [0.75, [SkillType.BIG_HAND]],
      [0.5, [SkillType.EXTRA_ARMS, SkillType.CATCH]],
      [0.25, [SkillType.DODGE]],
      [-5, [SkillType.NO_BALL]],
      [-2, UNRELIABLE],
      [-0.75, [SkillType.LONER]],
    ],
  },
};

const KICKING: Record<DeploymentRole, Taste> = {
  line: {
    pace: 0,
    strength: 0.5,
    agility: 0,
    armour: 0.25,
    skills: [
      [0.5, [SkillType.JUGGERNAUT, SkillType.LEAP, SkillType.POGO]],
      [0.25, [SkillType.FRENZY, SkillType.DAUNTLESS, SkillType.BLOCK]],
    ],
  },
  support: {
    pace: 0.25,
    strength: 0.25,
    agility: 0,
    armour: 0,
    skills: [
      [0.5, [SkillType.BLOCK, SkillType.TACKLE]],
      [0.25, [SkillType.GUARD]],
    ],
  },
  flank: {
    pace: 0.5,
    strength: 0,
    agility: 0.25,
    armour: 0,
    skills: [
      [0.5, TACKLERS],
      [0.25, [SkillType.BLOCK]],
    ],
  },
  deep: {
    pace: 0.5,
    strength: 0,
    agility: 0.25,
    armour: 0,
    skills: [
      [0.75, TACKLERS],
      [0.25, [SkillType.DIVING_CATCH, SkillType.BLOCK]],
      [-1.25, [SkillType.LONER]],
      [-1.25, UNRELIABLE],
    ],
  },
};

function exposure(player: Player): number {
  const { AV, ST } = player.stats;
  const steady = STEADYING.filter((skill) => hasSkill(player.skills, skill));
  const soft = FULLY_ARMOURED - AV - 1.5 * (ST - 3) - steady.length / 2;
  const premium = playerValue(player) / LINEMAN_VALUE - 1;
  return (Math.max(0, premium) * Math.max(0, soft)) / 3;
}

export const shelterDepth = ({ player, kicking }: Omit<Standing, "frame">) =>
  kicking && exposure(player) > WORTH_SHELTERING ? SHELTERED_DEPTH : 0;

const isBigGuy = (player: Player) => player.stats.ST >= BIG_GUY_STRENGTH;

function tasteFor(player: Player, taste: Taste): number {
  const { MA, ST, AG, AV } = player.stats;
  const skills = taste.skills.map(
    ([worth, held]) =>
      worth * held.filter((skill) => hasSkill(player.skills, skill)).length
  );
  return (
    taste.pace * MA +
    taste.strength * ST +
    taste.agility * (7 - AG) +
    taste.armour * AV +
    skills.reduce((sum, worth) => sum + worth, 0)
  );
}

interface Standing {
  readonly player: Player;
  readonly frame: Frame;
  readonly kicking: boolean;
}

export function standingWorth(
  { player, frame, kicking }: Standing,
  square: Square
): number {
  const { back, lane, touchline } = spotOf(frame, square);
  const big = isBigGuy(player);
  const perSquareBack =
    (big ? STANDING.bigGuyBack : 0) +
    STANDING.slowBack * (AVERAGE_PACE - player.stats.MA);
  const worth =
    -back * perSquareBack -
    STANDING.strengthPerLaneOffCentre * player.stats.ST * Math.abs(lane);
  const lanesOffCentre = Math.max(0, Math.abs(lane) - CENTRE_LANE);
  if (!kicking)
    return worth - (big ? STANDING.bigGuyPerLaneOffCentre * lanesOffCentre : 0);
  const inReach = Math.max(0, 1 - back / SHELTERED_DEPTH);
  const kept = worth - STANDING.kickingExposed * exposure(player) * inReach;
  if (wideZoneOf(frame, square) === null) return kept;
  return (
    kept +
    STANDING.kickingWide -
    (touchline ? STANDING.kickingTouchline : 0)
  );
}

interface Fitting extends Standing {
  readonly slot: FormationPosition;
}

export function squareFit({ slot, ...standing }: Fitting): number {
  const taste = (standing.kicking ? KICKING : RECEIVING)[slot.role ?? "support"];
  return standingWorth(standing, slot) + tasteFor(standing.player, taste);
}

export function slotFit(fitting: Fitting): number {
  const { player, kicking } = fitting;
  return (
    squareFit(fitting) +
    playerValue(player) / GOLD_PER_POINT +
    (kicking ? STANDING.kickingExposed * exposure(player) : 0)
  );
}

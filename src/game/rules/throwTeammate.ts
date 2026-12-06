import { PlayerStatus, hasTackleZone, type Player } from "../../types/Player";
import { SkillType, hasSkill } from "../../types/Skills";
import { PassController } from "../controllers/PassController";
import { GameConfig } from "../../config/GameConfig";
import { obstacleKindAt } from "./pitchSquares";

export type TeamMateMode = "throw" | "kick";

const MODE_SKILLS = [
  ["throw", SkillType.THROW_TEAM_MATE],
  ["kick", SkillType.KICK_TEAM_MATE],
] as const;

export function teamMateModes(player: Player): TeamMateMode[] {
  return MODE_SKILLS.filter(([, skill]) => hasSkill(player.skills, skill)).map(
    ([mode]) => mode
  );
}

export function isRightStuffEligible(player: Player): boolean {
  return hasSkill(player.skills, SkillType.RIGHT_STUFF) && player.stats.ST <= 3;
}

const THROWABLE_STATUSES = new Set<PlayerStatus>([
  PlayerStatus.ACTIVE,
  PlayerStatus.PRONE,
  PlayerStatus.STUNNED,
]);

export function isThrowableMate(
  thrower: Player,
  mate: Player
): mate is Player & { gridPosition: { x: number; y: number } } {
  return (
    mate.id !== thrower.id &&
    mate.teamId === thrower.teamId &&
    mate.gridPosition !== undefined &&
    THROWABLE_STATUSES.has(mate.status) &&
    isRightStuffEligible(mate)
  );
}

export const failsLandingOutright = (thrown: Player): boolean =>
  !hasTackleZone(thrown);

export function isThrowTeammateInRange(
  from: { x: number; y: number },
  to: { x: number; y: number }
): boolean {
  if (obstacleKindAt(to) === "market-stall") return false;
  const value = PassController.rangeValue(from, to);
  return value === 0 || value === 1;
}

export function shortThrowAims(from: {
  x: number;
  y: number;
}): { x: number; y: number }[] {
  const out: { x: number; y: number }[] = [];
  for (let x = 0; x < GameConfig.PITCH_WIDTH; x++)
    for (let y = 0; y < GameConfig.PITCH_HEIGHT; y++)
      if (
        (x !== from.x || y !== from.y) &&
        isThrowTeammateInRange(from, { x, y })
      )
        out.push({ x, y });
  return out;
}

export const SWOOP_FACINGS = ["north", "east", "south", "west"] as const;
export type SwoopFacing = (typeof SWOOP_FACINGS)[number];

export const SWOOP_FACING_INDEX: Record<SwoopFacing, number> = {
  north: 0,
  east: 2,
  south: 4,
  west: 6,
};

export function isSwoopFacing(value: unknown): value is SwoopFacing {
  return SWOOP_FACINGS.some((facing) => facing === value);
}

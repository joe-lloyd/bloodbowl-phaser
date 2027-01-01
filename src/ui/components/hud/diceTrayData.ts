import type { BlockResultType } from "../../../services/BlockResolutionService";
import type { GameEventMap } from "../../../services/EventBus";
import type { GameEventNames } from "../../../types/events";
import type { DiceRoll, DiceTeam } from "../../dice/diceScene";
import { MatchRegistry } from "../../../services/MatchServices";
import type { Team, TeamColors } from "../../../types/Team";
import { kitOf } from "../../../game/presentation/kits";
import { isBlockDice, isD6, isD8, isD16 } from "../../dice/thrownDice";
type RollEvent = GameEventMap[typeof GameEventNames.DiceRoll];

export const BLOCK_VALUE: Record<BlockResultType, number> = {
  skull: 1,
  "both-down": 2,
  push: 3,
  "pow-dodge": 5,
  pow: 6,
};

export function asList<T>(value: T | T[]): T[] {
  return Array.isArray(value) ? value : [value];
}

export function toDice(event: RollEvent): Omit<DiceRoll, "team"> | null {
  const values = asList(event.value);
  if (isBlockDice(event.diceType)) {
    const faces = values.map((value) => blockValue(value));
    return faces.every((face): face is number => face !== undefined)
      ? { kind: "block", values: faces }
      : null;
  }
  const numbered = numberedDie(event.diceType);
  if (!numbered) return null;
  const pips = values.map(Number);
  return pips.length > 0 &&
    pips.every((v) => Number.isSafeInteger(v) && v >= 1 && v <= numbered.sides)
    ? { kind: numbered.kind, values: pips }
    : null;
}

export const ROLLED_TOGETHER: readonly (readonly [string, string])[] = [
  ["Kickoff Deviate Direction", "Kickoff Deviate Distance"],
  ["Throw-in Direction", "Throw-in Distance"],
  ["Wall Ricochet Direction", "Wall Ricochet Distance"],
];

const WORDS_ON = new URLSearchParams(globalThis.location?.search ?? "").has("words") && !globalThis.location.search.includes("words=now");
export function rolledTogether(first: string | undefined, then: string | undefined): boolean {
  if (WORDS_ON && first === "Swoop Direction" && then === "Swoop Distance") return true;
  return ROLLED_TOGETHER.some(([a, b]) => a === first && b === then);
}

export function teamLook(teamId?: string): DiceTeam | null {
  if (!MatchRegistry.isInitialized()) return null;
  const { gameService } = MatchRegistry.getInstance();
  const rollerId = teamId ?? gameService.getActiveTeamId();
  if (!rollerId) return null;
  const team = gameService.getTeam(rollerId);
  if (!team) return null;
  return diceTeam(team, kitOf(gameService.getTeams(), team.id));
}

export function diceTeam(team: Team, kit: TeamColors): DiceTeam {
  return {
    key: team.id,
    race: team.rosterName.split(" ", 1).join("").toLowerCase(),
    initial: team.name.charAt(0).toUpperCase(),
    primary: kit.primary,
    secondary: kit.secondary,
  };
}

function blockValue(value: string | number): number | undefined {
  const name = String(value);
  const entry = Object.entries(BLOCK_VALUE).find(([face]) => face === name);
  return entry?.[1];
}

function numberedDie(diceType: string): { kind: "d6" | "d8" | "d16"; sides: number } | null {
  if (isD6(diceType)) return { kind: "d6", sides: 6 };
  if (isD8(diceType)) return { kind: "d8", sides: 8 };
  if (isD16(diceType)) return { kind: "d16", sides: 16 };
  return null;
}

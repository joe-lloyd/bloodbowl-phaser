import { COMPUTER_TEAM_CATALOGUE } from "../../data/computerTeamCatalogue";
import { getRosterByRosterName } from "../../data/RosterTemplates";
import { PositionKeyWord, type PlayerTemplate } from "../../types/Player";
import type { RosterName, TeamColors } from "../../types/Team";
import manifest from "./spriteManifest.json";

const LINEUP_SIZE = 7;
const UNLISTED_COLORS: TeamColors = { primary: 0x8e1b1b, secondary: 0xffffff };
const POSITIONS: Readonly<Record<string, Readonly<Record<string, string>>>> = manifest.positions;

export interface RosterLineupArt {
  readonly models: readonly string[];
  readonly colors: TeamColors;
}

function representatives(players: readonly PlayerTemplate[]): PlayerTemplate[] {
  const lineman = players.find((player) => player.keywords.includes(PositionKeyWord.LINEMAN)) ?? players[0];
  const biggest = [...players].sort((a, b) => b.stats.ST - a.stats.ST)[0];
  if (!lineman || !biggest) throw new Error("Cannot illustrate an empty roster");
  const unique = [...new Set([lineman, biggest, ...players])].slice(0, LINEUP_SIZE);
  return [...unique, ...Array.from({ length: LINEUP_SIZE - unique.length }, () => lineman)];
}

export function rosterLineupArt(name: RosterName): RosterLineupArt | null {
  const examples = representatives(getRosterByRosterName(name).playerTemplates);
  const models = examples.flatMap(({ positionName }) => {
    const model = POSITIONS[name]?.[positionName];
    return model ? [model] : [];
  });
  if (models.length !== examples.length) return null;
  return {
    models,
    colors: COMPUTER_TEAM_CATALOGUE.find((entry) => entry.rosterName === name)?.colors ?? UNLISTED_COLORS,
  };
}

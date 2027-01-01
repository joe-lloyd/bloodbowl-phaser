import { COMPUTER_TEAM_CATALOGUE } from "../../data/computerTeamCatalogue";
import { getRosterByRosterName } from "../../data/RosterTemplates";
import { SECRET_POSITION_MODELS } from "../../data/secretLeague/secretRosters";
import { PositionKeyWord, type PlayerAppearance, type PlayerTemplate } from "../../types/Player";
import type { RosterName, TeamColors } from "../../types/Team";
import manifest from "./spriteManifest.json";

const LINEUP_SIZE = 7;
export const SECRET_COLORS: TeamColors = { primary: 0x5a2a7a, secondary: 0xc8a04a };
const UNLISTED_COLORS: TeamColors = { primary: 0x8e1b1b, secondary: 0xffffff };
const SMOOTH_SECRET_ROSTERS: ReadonlySet<string> = new Set([
  "Albion",
  "Araby",
  "Avelorn",
  "Barrow King",
  "Beastmen",
  "Bhagar",
  "Black Ark",
  "Black Dwarf",
  "Blood Dragon",
  "Border Princes",
  "Cathay",
  "Centigor",
  "Chaos Imp",
  "Clan Eshin",
  "Clan Mordkin",
  "Clan Mors",
  "Clan Moulder",
  "Clan Pestilens",
  "Clan Skryre",
  "Cult of Manann (mathann)",
  "Cult of Morr",
  "Cult of Myrmidia",
  "Cult of Ranald",
  "Cult of Taal and Rhya",
  "Cult of Ulric",
  "Daemons of Khorne",
  "Daemons of Malal",
  "Daemons of Nurgle",
  "Daemons of Slaanesh",
  "Daemons of Tzeentch",
  "Daemonsmith",
  "Danse Macabre",
  "Dryad",
  "Dust Goblin",
  "Dwarf Engineer (zhufbar)",
  "Dwarf Runner (karak Eight Peaks)",
  "Elemental - Air",
  "Elemental - Earth",
  "Elemental - Fire",
  "Elemental - Water",
  "Ethereal",
  "Fimir",
  "Giant",
  "Giant Spider",
  "Gnoblar",
  "Gnome Tinkers",
  "Hill Goblin",
  "Hobgoblin",
  "Hung",
  "Isha",
  "Kingdom of Ind",
  "Kurnous",
  "Lahmian",
  "Lumbria",
  "Lybaras",
  "Mahrak",
  "Nautican",
  "Ninja Halfling",
  "Nippon",
  "Nuln Engineer",
  "Rasetra",
  "Savage Orc",
  "Simyin",
  "Skink",
  "Slaanesh",
  "Slann",
  "Slayers (karak Kadrin)",
  "Snakemen",
  "Squig",
  "Treemen",
  "Undead Pirate",
  "Von Carstein",
  "Were",
  "Zoat",
]);
const POSITIONS: Readonly<Record<string, Readonly<Record<string, string>>>> = manifest.positions;

export interface RosterLineupArt {
  readonly models: readonly string[];
  readonly appearances?: readonly (PlayerAppearance | undefined)[];
  readonly colors: TeamColors;
}

export function catalogueLineup(name: string): RosterLineupArt | null {
  if (name === "Eonir") {
    const warrior = "eonir_kithband";
    return { models: [warrior, "eonir_treekin", "eonir_strider", warrior, warrior, warrior, warrior], colors: SECRET_COLORS };
  }
  if (name === "Flesh Golem") {
    const zombie = "tailor_zombie";
    const female = { body: "f" };
    return {
      models: [zombie, "tailor_flesh_golem", "giant_hand", "patchwork_man", zombie, zombie, zombie],
      appearances: [undefined, undefined, undefined, undefined, female, undefined, female],
      colors: SECRET_COLORS,
    };
  }
  if (name === "Malal") {
    const renegade = "malal_renegade";
    const female = { body: "f" };
    return {
      models: [renegade, "malal_beast", renegade, renegade, renegade, renegade, renegade],
      appearances: [undefined, undefined, female, female, undefined, female, undefined],
      colors: SECRET_COLORS,
    };
  }
  if (name !== "Werewolf") return null;
  const line = "werewolf_lineman";
  return { models: [line, "werewolf_raker", line, line, line, line, line], colors: SECRET_COLORS };
}

function representatives(players: readonly PlayerTemplate[]): PlayerTemplate[] {
  const lineman = players.find((player) => player.keywords.includes(PositionKeyWord.LINEMAN)) ?? players[0];
  const biggest = [...players].sort((a, b) => b.stats.ST - a.stats.ST)[0];
  if (!lineman || !biggest) throw new Error("Cannot illustrate an empty roster");
  const unique = [...new Set([lineman, biggest, ...players])].slice(0, LINEUP_SIZE);
  return [...unique, ...Array.from({ length: LINEUP_SIZE - unique.length }, () => lineman)];
}

export function rosterLineupArt(name: RosterName): RosterLineupArt | null {
  const preview = catalogueLineup(name);
  if (preview) return preview;
  const secret = SMOOTH_SECRET_ROSTERS.has(name);
  const positions = secret ? SECRET_POSITION_MODELS[name] : POSITIONS[name];
  if (!positions) return null;
  const examples = representatives(getRosterByRosterName(name).playerTemplates);
  const models = examples.map(({ positionName }) => positions[positionName]);
  if (!models.every((model): model is string => Boolean(model))) return null;
  return {
    models,
    colors: secret ? SECRET_COLORS : COMPUTER_TEAM_CATALOGUE.find((entry) => entry.rosterName === name)?.colors ?? UNLISTED_COLORS,
  };
}

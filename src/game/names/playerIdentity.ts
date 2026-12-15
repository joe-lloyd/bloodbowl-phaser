import type { Player, PlayerAppearance, PlayerTemplate } from "../../types/Player";
import type { Team } from "../../types/Team";
import { hirePlayer } from "../rules/teamPricing";
import { lookOptions } from "../presentation/layered/layeredModels";
import { randomAppearance, seededRandom, type Random } from "../presentation/layered/looks";
import { artPositionOf, modelFor } from "../presentation/playerArt";
import { formatPlayerName, generatePlayerName, nameBookFor, type Gender } from "./playerNames";

interface PlayerIdentity {
  readonly name: string | undefined;
  readonly appearance: PlayerAppearance | undefined;
}

export interface PositionRef {
  readonly rosterName: string;
  readonly positionName: string;
}

function genderOf(appearance: PlayerAppearance | undefined, random: Random): Gender {
  const body = appearance?.["body"];
  if (body === "f") return "female";
  if (body === "m") return "male";
  return random() < 0.5 ? "female" : "male";
}

export function rollName(position: PositionRef, appearance: PlayerAppearance | undefined, random: Random = Math.random): string | undefined {
  const book = nameBookFor(position.rosterName, position.positionName);
  return book ? formatPlayerName(generatePlayerName(book, genderOf(appearance, random), random)) : undefined;
}

function rollIdentity(position: PositionRef, random: Random = Math.random): PlayerIdentity {
  const options = lookOptions(modelFor(position.rosterName, position.positionName));
  const appearance = options.length > 0 ? randomAppearance(options, random) : undefined;
  return { name: rollName(position, appearance, random), appearance };
}

export function appearanceOf(player: Pick<Player, "id" | "appearance" | "positionName" | "artPosition">, rosterName: string): PlayerAppearance | undefined {
  const options = lookOptions(modelFor(rosterName, artPositionOf(player)));
  const saved = player.appearance;
  const body = options[0];
  if (!body || (saved && body[2].some(([value]) => value === saved["body"]))) return saved;
  const rolled = randomAppearance(options, seededRandom(player.id));
  return saved ? { ...saved, body: rolled["body"] ?? "" } : rolled;
}

function giveIdentity(team: Pick<Team, "rosterName">, player: Player): void {
  const identity = rollIdentity({ rosterName: team.rosterName, positionName: player.positionName });
  if (identity.name) player.playerName = identity.name;
  if (identity.appearance) player.appearance = identity.appearance;
}

export function hireWithIdentity(team: Team, template: PlayerTemplate): ReturnType<typeof hirePlayer> {
  const hired = hirePlayer(team, template);
  if (hired.player) giveIdentity(team, hired.player);
  return hired;
}

import { SECRET_CATALOGUE_NAMES } from "../../../data/secretLeague/secretRosters";
import { type RosterName } from "../../../types/Team";

export function rosterArtSrc(name: RosterName): string {
  const secret = SECRET_CATALOGUE_NAMES.get(name);
  const art = secret
    ? `/sprites/roster-picker/secret/${encodeURIComponent(secret)}`
    : `/sprites/roster-picker/${encodeURIComponent(name)}`;
  return `${art}.png`;
}

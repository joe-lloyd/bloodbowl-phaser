import { SECRET_CATALOGUE_NAMES } from "../../../data/secretLeague/secretRosters";
import { type RosterName } from "../../../types/Team";

export function rosterArtSrc(name: RosterName): string {
  const secret = SECRET_CATALOGUE_NAMES.get(name);
  const art = secret
    ? `/assets/roster-picker/secret/${encodeURIComponent(secret)}`
    : `/assets/roster-picker/${encodeURIComponent(name)}`;
  return `${art}.png`;
}

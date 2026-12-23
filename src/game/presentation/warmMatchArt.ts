import { warmFiles } from "../../boundary/warmFiles";
import type { Team } from "../../types/Team";
import { appearanceOf } from "../names/playerIdentity";
import { matchArtFiles } from "./layered/layeredModels";
import { artPositionOf, modelFor } from "./playerArt";

export function warmMatchArt(team: Team): void {
  const files = team.players.flatMap((player) => {
    const rosterName = player.artRoster ?? team.rosterName;
    return matchArtFiles({
      model: modelFor(rosterName, artPositionOf(player)),
      appearance: appearanceOf(player, rosterName),
      colors: team.colors,
    });
  });
  warmFiles([...new Set(files)].sort((a, b) => Number(b.includes("/stand.")) - Number(a.includes("/stand."))));
}

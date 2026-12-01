import { describe, expect, it } from "vitest";
import { lineupPicks } from "../../../src/ui/components/common/lineupArt";
import { createComputerTeamFromTemplate, getComputerTeamTemplates } from "../../../src/competition/computerTeamTemplates";
import { PlayerStatus } from "../../../src/types/Player";
import { playerValue } from "../../../src/types/Team";
import { modelFor } from "../../../src/game/presentation/playerArt";
import { appearanceOf } from "../../../src/game/names/playerIdentity";
import { fixtureValue } from "../../../src/testing/fixtureValue";

function team() {
  const template = fixtureValue(getComputerTeamTemplates()[0]);
  return createComputerTeamFromTemplate(template.id);
}

describe("team lineup picks", () => {
  it("draws the team's own players, most valuable first, up to seven", () => {
    const squad = team();
    const best = fixtureValue([...squad.players].sort((a, b) => playerValue(b) - playerValue(a))[0]);
    const picks = lineupPicks(squad);

    expect(picks.length).toBe(Math.min(7, squad.players.length));
    expect(picks[0]).toEqual({
      model: modelFor(squad.rosterName, best.positionName),
      appearance: appearanceOf(best, squad.rosterName),
    });
  });

  it("leaves dead players out", () => {
    const squad = team();
    for (const player of squad.players) player.status = PlayerStatus.DEAD;

    expect(lineupPicks(squad)).toEqual([]);
  });
});

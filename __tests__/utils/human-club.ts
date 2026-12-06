import { getRosterByRosterName } from "../../src/data/RosterTemplates";
import { foundClub } from "../../src/game/rules/club";
import { hirePlayer } from "../../src/game/rules/teamPricing";
import { chooseFirstLinemanAsVeteran } from "../../src/game/rules/veteran";
import { fixtureValue } from "../../src/testing/fixtureValue";
import { RosterName, type Team } from "../../src/types/Team";

export function newHumanClub(): Team {
  const club = foundClub("Altdorf Anvils", RosterName.HUMAN);
  const lineman = fixtureValue(
    getRosterByRosterName(RosterName.HUMAN).playerTemplates.find(
      (template) => template.positionName === "Human Lineman"
    )
  );
  for (let index = 0; index < 7; index++) hirePlayer(club, lineman);
  chooseFirstLinemanAsVeteran(club);
  return club;
}

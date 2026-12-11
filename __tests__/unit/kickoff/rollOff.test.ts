import { describe, expect, it } from "vitest";
import { DiceController } from "../../../src/game/controllers/DiceController";
import { rollOff } from "../../../src/game/kickoff/kickoffDice";
import { EventBus } from "../../../src/services/EventBus";
import { GameEventNames } from "../../../src/types/events";
import { RosterName, createTeam } from "../../../src/types/Team";
import { fixedRandom } from "../../utils/fixedRandom";

describe("a kick-off roll-off", () => {
  it("caps a 6 plus a Cheerleader at 6, so it ties a plain 6", async () => {
    const eventBus = new EventBus();
    const log: string[] = [];
    eventBus.on(GameEventNames.UI_GameLog, (line) => {
      log.push(line);
    });
    const cheered = createTeam("Cheered", RosterName.HUMAN, { primary: 0, secondary: 0 }, 50_000);
    const plain = createTeam("Plain", RosterName.ORC, { primary: 0, secondary: 0 }, 60_000);
    cheered.cheerleaders = 1;

    const winners = await rollOff(
      { eventBus, diceController: new DiceController(eventBus, fixedRandom(6)), diceShown: () => Promise.resolve() },
      {
        label: "Cheering Fans",
        modifierName: "Cheerleaders",
        modifierOf: (team) => team.cheerleaders,
        pick: "highest",
        stakes: "higher total gets an extra assist",
      },
      [cheered, plain]
    );

    expect(winners).toEqual([cheered, plain]);
    expect(log).toEqual([
      "Cheering Fans — Cheered: D6 6 + 1 = 6, a D6 never goes above 6",
      "Cheering Fans — Plain: D6 6 + 0 = 6",
    ]);
  });
});

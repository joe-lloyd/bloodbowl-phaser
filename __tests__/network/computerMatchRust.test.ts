import { afterEach, describe, expect, it } from "vitest";
import {
  deathbowlSaveSlot,
  getLocalMatchSaveRepository,
} from "../../src/game/persistence/MatchSaveRepository";
import { seatPlanOf } from "../../src/network/seatPlan";
import { matchStart } from "../../src/rust/matchStart";
import { createSimGame } from "../../src/simulation/runMatch";
import { RosterName } from "../../src/types/Team";
import { deathbowlGame } from "../utils/deathbowlGame";

function pairSave() {
  const game = createSimGame(9, [RosterName.HUMAN, RosterName.ORC], 2, "sevens-lineup");
  return game.matchSave();
}

describe("Rust match launch", () => {
  afterEach(() => {
    getLocalMatchSaveRepository().clear();
    deathbowlSaveSlot.clear();
  });

  it("resumes each match from its own slot and keeps the human seat", () => {
    const pair = pairSave();
    const arena = deathbowlGame().matchSave();
    const human = pair.teams[1].id;
    const north = arena.teams[1].id;
    const regular = { ...pair, computer: seatPlanOf(pair.teams, human, "hard") };
    const four = { ...arena, computer: seatPlanOf(arena.teams, north, "standard") };
    getLocalMatchSaveRepository().write(regular);
    deathbowlSaveSlot.write(four);

    const computer = matchStart({ opponents: "computer" }, null);
    expect(computer?.save).toEqual(regular);
    expect(computer?.computer).toEqual({ humanTeamId: human, difficulty: "hard" });

    const deathbowl = matchStart({ opponents: "deathbowl" }, null);
    expect(deathbowl?.save).toEqual(four);
    expect(deathbowl?.computer).toEqual({ humanTeamId: north, difficulty: "standard" });
    expect(deathbowl?.teams).toHaveLength(4);
    expect(matchStart({}, null)).toBeNull();
  });

  it("keeps a local save out of fresh computer matches and copies the routed teams", () => {
    const local = pairSave();
    getLocalMatchSaveRepository().write(local);
    const [team1, team2] = local.teams;
    const start = matchStart({ opponents: "computer" }, {
      team1, team2, computerTeamId: team1.id, difficulty: "unknown",
    });
    expect(start?.save).toBeUndefined();
    expect(start?.teams[1]).not.toBe(team2);
    expect(start?.computer).toEqual({ humanTeamId: team2.id, difficulty: "standard" });
    expect(matchStart({}, null)?.save).toEqual(local);
  });
});

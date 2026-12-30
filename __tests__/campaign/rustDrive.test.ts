import { expect, it } from "vitest";
import type { Career } from "../../src/boundary/career";
import { restoreMatchSave } from "../../src/headless/serialization";
import { scriptedMatch } from "../../src/rust/scriptedMatch";
import { fixtureValue } from "../../src/testing/fixtureValue";
import { RosterName } from "../../src/types/Team";
import { finish, prepareDrive } from "../../src/ui/career/drives";

it.each([0, 1])("preserves the scripted drive and the clock on route %i", choice => {
  const run: Career = {
    club: "Rags", name: "Renn", talent: "Dodge", origin: "Human",
    crew: RosterName.HUMAN, results: [],
  };
  for (let chapter = 0; chapter < 7; chapter++) {
    const drive = prepareDrive(run, choice);
    const { teams, opening } = drive;
    const start = scriptedMatch(teams, opening);
    const saved = fixtureValue(start.save);
    const { state } = restoreMatchSave(saved);
    const { turn } = opening.state;
    expect(start.computer?.humanTeamId).toBe(teams[0].id);
    expect(saved.drive.kickingTeamId).toBe(opening.kicking);
    expect(saved.drive.receivingTeamId).toBe(turn.teamId);
    expect(saved.turnManager?.turnCounts).toEqual({
      [turn.teamId]: turn.turnNumber,
      [opening.kicking]: turn.turnNumber - 1,
    });
    expect(state.weather).toBe(opening.state.weather);
    expect(state.score).toEqual(opening.state.score);
    expect(state.balls).toEqual(opening.state.balls);
    expect(state.activeTeamId).toBe(opening.state.activeTeamId);
    run.results.push(finish(drive, state));
  }
});

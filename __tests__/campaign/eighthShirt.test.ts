import { describe, expect, it } from "vitest";
import type { Career, Result } from "../../src/boundary/career";
import { placeBall } from "../../src/game/rules/balls";
import { carrierMayPass } from "../../src/game/kickoff/ballConditions";
import { isPlayableSquare, PITCH_LAYOUTS } from "../../src/game/variants/pitchLayouts";
import { fixtureValue } from "../../src/testing/fixtureValue";
import { PlayerStatus } from "../../src/types/Player";
import { RosterName } from "../../src/types/Team";
import { finish, prepareDrive } from "../../src/ui/career/drives";
import { chapter } from "../../src/ui/career/story";

const blank: Result = {
  side: "draw", number: 0, choice: 0, scorer: "", turns: 2, dead: [], hurt: [],
};
const start = (count: number): Career => ({
  club: "Rags", name: "Renn", talent: "Block", origin: "Orc", crew: RosterName.ELVEN_UNION,
  results: Array.from({ length: count }, () => blank),
});

describe("The Eighth Shirt", () => {
  it.each([0, 1])("fields each short side without reserves or blocked squares on route %i", choice => {
    const run = start(0);
    const sizes = [];
    for (let i = 0; i < 7; i++) {
      const drive = prepareDrive(run, choice);
      const players = drive.teams.flatMap(team => team.players);
      const squares = players.map(p => fixtureValue(p.gridPosition));
      const layout = PITCH_LAYOUTS[drive.play.venue];
      expect(squares.every(s => isPlayableSquare(layout, s))).toBe(true);
      expect(new Set(squares.map(s => JSON.stringify(s))).size).toBe(players.length);
      sizes.push(drive.teams.map(team => team.players.length));
      run.results.push(finish(drive, drive.opening.state));
    }
    expect(sizes).toEqual([[3,3],[4,4],[5,6],[6,6],[6,6],[7,7],[7,7]]);
    expect(chapter(run).task).toContain("play-in");
  });

  it("awards the shirts on possession and brings the mixed team to the sewer", () => {
    const run = start(1);
    const drive = prepareDrive(run, 1);
    const { state } = drive.opening;
    const bell = fixtureValue(drive.teams[0].players[1]);
    placeBall(state, 0, fixtureValue(bell.gridPosition));
    run.results.push(finish(drive, state));
    const sewer = prepareDrive(run, 0);
    expect(sewer.teams[0].players.map(p => p.artRoster)).toEqual(["Orc", "Elven Union", "Elven Union", "Ogre", "Skaven"]);
    expect(sewer.teams[0].rerolls).toBe(1);
    expect(carrierMayPass(sewer.opening.state)).toBe(false);
  });

  it("retires the hero, remembers the first half and sends a losing side to the coast", () => {
    const run = start(5);
    run.results.push({ ...blank, side: "them" });
    const final = prepareDrive(run, 1);
    expect(final.teams[0].players.map(p => p.playerName)).toEqual(["Ash","Bell","Rook","Pip","Wick","Minn","Nell"]);
    run.results.push(finish(final, final.opening.state));
    expect(chapter(run).task).toContain("Coastal");
  });
});

it("keeps a trial injury off the next recruit and carries the market score into the reply", () => {
  const run = start(0);
  run.results.push({ ...blank, hurt: [2] });
  expect(prepareDrive(run, 0).teams[0].players[1]?.playerName).toBe("Bell");
  run.results.push(blank, blank, { ...blank, side: "them", number: 2 });
  const reply = prepareDrive(run, 0);
  expect(reply.opening.state.score[reply.teams[1].id]).toBe(1);
  expect(reply.teams[1].players.map(p => p.playerName)).not.toContain("Big Walter");
});

it("returns the regulars after one drive even when both stand-ins go down", () => {
  const run = start(1);
  run.results.push({ ...blank, hurt: [2, 4] });
  const sewer = prepareDrive(run, 0);
  const players = sewer.teams[0].players;
  fixtureValue(players[1]).status = PlayerStatus.INJURED;
  fixtureValue(players[3]).status = PlayerStatus.DEAD;
  const result = finish(sewer, sewer.opening.state);
  expect(result.dead).toEqual([{ name: "Stand-in 4", number: 4 }]);
  expect(result.hurt).toEqual([2]);
  run.results.push(result);
  expect(prepareDrive(run, 0).teams[0].players.map(p => p.playerName)).toEqual(["Renn", "Bell", "Rook", "Pip", "Wick", "Minn"]);
});

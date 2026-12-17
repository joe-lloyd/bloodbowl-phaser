import { expect, it } from "vitest";
import { careerSchema, type Career, type Result } from "../../src/boundary/career";
import { fallen } from "../../src/boundary/careerBook";
import { parseDirection } from "../../src/boundary/direction";
import { ballOf } from "../../src/game/rules/balls";
import { isPlayableSquare, PITCH_LAYOUTS } from "../../src/game/variants/pitchLayouts";
import { fixtureValue } from "../../src/testing/fixtureValue";
import { PlayerStatus } from "../../src/types/Player";
import { RosterName } from "../../src/types/Team";
import { original, rehearsal } from "../../src/ui/career/direction";
import { finish, prepareDrive } from "../../src/ui/career/drives";
import { chapter } from "../../src/ui/career/story";

const coach: Career = {
  origin: "Elf", name: "Renn", talent: "Dodge", club: "Larks", crew: RosterName.HUMAN, results: [],
};

function outcome(drive: ReturnType<typeof prepareDrive>, side: Result["side"]) {
  const scoring = drive.teams[side === "us" ? 0 : 1];
  const goal = { teamId: scoring.id, scorerId: fixtureValue(scoring.players[0]).id };
  return finish(drive, drive.opening.state, side === "draw" ? undefined : goal);
}

it.each([
  ["us", ["Gatekeepers", "stadium"], "Cup winners · 3 – 0"],
  ["them", ["Salt Witches", "beach"], "Runners-up · 0 – 3"],
  ["draw", ["Riveters", "street"], "Cup shared · 0 – 0"],
] as const)("takes the %s route through all four away acts", (side, qualifier, ending) => {
  const run = rehearsal(coach, 7);
  run.results[6] = { ...fixtureValue(run.results[6]), side };
  const first = prepareDrive(run, 0);
  expect([first.teams[1].name, first.play.venue]).toEqual(qualifier);
  for (let i = 7; i < 19; i++) {
    const script = original(run);
    expect(parseDirection(JSON.stringify(script), i)?.title).toBe(script.title);
    for (const choice of [0, 1]) {
      const drive = prepareDrive(run, choice);
      const [home, away] = drive.teams;
      expect(home.players[0]?.playerName).toBe("Ash");
      const players = [...home.players, ...away.players];
      const squares = players.map(p => fixtureValue(p.gridPosition));
      expect(new Set(squares.map(s => JSON.stringify(s))).size).toBe(14);
      expect(squares.every(s => isPlayableSquare(PITCH_LAYOUTS[drive.play.venue], s))).toBe(true);
      const carriers = players.filter(p => ballOf(drive.opening.state, p) !== undefined);
      expect(carriers.map(p => p.teamId)).toEqual([drive.opening.state.activeTeamId]);
    }
    run.results.push(outcome(prepareDrive(run, 1), side));
  }
  expect(chapter(careerSchema.parse(run))).toMatchObject({ task: ending, answers: [] });
});

it("lets an injured Ash call plays from the bench without killing the coach", () => {
  const run = rehearsal(coach, 7);
  const drive = prepareDrive(run, 0);
  const ash = fixtureValue(drive.teams[0].players[0]);
  expect(ash.playerName).toBe("Ash");
  ash.status = PlayerStatus.DEAD;
  run.results.push(finish(drive, drive.opening.state));
  expect(fallen(run)).toBe(false);
  expect(chapter(run).words[0]).toMatchObject({ speaker: 14, poses: { 14: "sink" }, moods: { 14: "quiet" } });
  expect(prepareDrive(run, 0).teams[0].players[0]?.playerName).toBe("Stand-in 1");
});

it("rewards a scoreless defensive stand and remembers who called the plays", () => {
  const run = rehearsal(coach, 9);
  expect(prepareDrive(run, 0).teams[0].rerolls).toBe(1);
  expect(chapter(run).words[0]?.text).toContain("toll");
  const final = rehearsal(run, 16);
  const recalls = () => chapter(final).words.find(line => line.text.includes("Kit’s run"))?.text;
  expect(recalls()).toContain("let me call");
  final.results = final.results.map((r): Result => ({ ...r, choice: 1 }));
  expect(recalls()).toContain("kept most");
});

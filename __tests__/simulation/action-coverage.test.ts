import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { mergeCoverage, readCoverage } from "../../scripts/coach/action-coverage/model";
import type { Candidate, DecisionPoint } from "../../src/simulation/candidates";
import { createSimGame } from "../../src/simulation/runMatch";
import { emptyUsage, watchMatch } from "../../src/simulation/telemetry";
import { GameEventNames } from "../../src/types/events";
import { GamePhase } from "../../src/types/GameState";
import { RosterName } from "../../src/types/Team";

const rosters = { Human: { matches: 1, completed: 1, usage: emptyUsage(), held: { Block: 1 } } };

function coverageFile(sevens: Record<string, unknown>) {
  const file = path.join(mkdtempSync(path.join(tmpdir(), "coverage-")), "merged.json");
  writeFileSync(file, JSON.stringify({ format: "bb7-coverage", gameTypes: { sevens } }));
  return readCoverage(file);
}

describe("coverage files", () => {
  it("reads a file from before the coach was recorded as the planner on starting rosters", () => {
    const old = coverageFile({ seeds: [1], rosters });
    expect(old.gameTypes["sevens"]?.play).toEqual({ coach: { level: "planner" }, teams: "starting", held: "squad" });
  });

  it("refuses to merge one game type played two ways", () => {
    const planner = coverageFile({ seeds: [1], rosters });
    const pitch = coverageFile({ play: { coach: { level: "planner" }, teams: "starting", held: "pitch" }, seeds: [2], rosters });
    expect(() => mergeCoverage([planner, pitch])).toThrow("cannot merge");
  });
});

const simGame = () => createSimGame(1, [RosterName.HUMAN, RosterName.ORC], 3, "sevens-lineup", "sevens");

const answer = (accept: boolean): Candidate => ({
  kind: "decision",
  commands: [{ type: "use-reaction", accept }],
  label: accept ? "Use Pile Driver" : "Do not use Pile Driver",
});

describe("coverage telemetry", () => {
  it("counts a reaction as offered each time it is asked and chosen only when accepted", () => {
    const game = simGame();
    const telemetry = watchMatch(game);
    const teamId = game.ctx.teams[0].id;
    const point: DecisionPoint = {
      teamId,
      phase: GamePhase.PLAY,
      pending: { type: "reaction", playerId: "p1", chooserTeamId: teamId, skill: "Pile Driver", prompt: "Pile Driver?" },
      candidates: [answer(true), answer(false)],
    };
    telemetry.decided(point, answer(true));
    telemetry.decided(point, answer(false));
    const side = telemetry.team(teamId);
    expect([side.offered["reaction:Pile Driver"], side.chosen["reaction:Pile Driver"]]).toEqual([2, 1]);
  });

  it("holds only the skills of players set up on the pitch", () => {
    const game = simGame();
    const telemetry = watchMatch(game);
    const team = game.ctx.teams[0];
    const { players } = team;
    const fielded = players.slice(0, 3);
    for (const p of players.slice(3)) delete p.gridPosition;
    for (const [x, p] of fielded.entries()) p.gridPosition = { x: 5 + x, y: 5 };
    game.ctx.eventBus.emit(GameEventNames.SetupConfirmed, team.id);
    const skillsOf = (some: typeof players) => [...new Set(some.flatMap((p) => p.skills.map((s) => s.type)))].sort();
    const { held } = telemetry.team(team.id);
    expect([held, skillsOf(players).length > held.length]).toEqual([skillsOf(fielded), true]);
  });
});

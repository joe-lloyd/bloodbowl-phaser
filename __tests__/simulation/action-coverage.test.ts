import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { mergeCoverage, readCoverage } from "../../scripts/coach/action-coverage/model";
import { deathbowlTableFor } from "../../scripts/coach/action-coverage/play";
import { getStandardRosterNames } from "../../src/data/RosterTemplates";
import type { Candidate, DecisionPoint } from "../../src/simulation/candidates";
import { createSimGame } from "../../src/simulation/runMatch";
import { emptyUsage, watchMatch } from "../../src/simulation/telemetry";
import { GameEventNames } from "../../src/types/events";
import { GamePhase } from "../../src/types/GameState";
import { RosterName } from "../../src/types/Team";
import { SkillType, getSkill } from "../../src/types/Skills";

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

describe("Deathbowl coverage tables", () => {
  it("seats every roster equally often against a changing set of rivals", () => {
    const names = getStandardRosterNames();
    const first = Math.ceil(2_000_000 / names.length) * names.length;
    const tables = Array.from({ length: names.length * 10 }, (_, i) => deathbowlTableFor(first + i));
    const seats = (roster: RosterName) => tables.flat().filter((seated) => seated === roster).length;
    const rivals = (roster: RosterName) => new Set(tables.filter((table) => table.includes(roster)).flat()).size - 1;
    expect({
      distinctTables: tables.every((table) => new Set(table).size === 4),
      seatsPerRoster: [...new Set(names.map((roster) => seats(roster)))],
      fewestRivals: Math.min(...names.map((roster) => rivals(roster))),
    }).toEqual({ distinctTables: true, seatsPerRoster: [40], fewestRivals: 28 });
  });
});

const simGame = () => createSimGame(1, [RosterName.HUMAN, RosterName.ORC], 3, "sevens-lineup", "sevens");

const answer = (accept: boolean): Candidate => ({
  kind: "decision",
  commands: [{ type: "use-reaction", accept }],
  label: accept ? "Use Pile Driver" : "Do not use Pile Driver",
});

const launch = (mode: "throw" | "kick"): Candidate => ({
  kind: "step",
  commands: [{ type: "throw-teammate", throwerId: "p1", teammateId: "p2", x: 5, y: 5, mode }],
  label: `${mode} a team-mate`,
});

const teamMateDeclaration = (playerId: string): Candidate => ({
  kind: "declare",
  commands: [{ type: "declare-action", playerId, action: "throwTeamMate" }],
  label: "throw a team-mate",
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

  it("counts a kick launch and a throw launch under their own keys", () => {
    const game = simGame();
    const telemetry = watchMatch(game);
    const teamId = game.ctx.teams[0].id;
    const point: DecisionPoint = { teamId, phase: GamePhase.PLAY, pending: null, candidates: [launch("throw"), launch("kick")] };
    telemetry.decided(point, launch("kick"));
    telemetry.decided(point, launch("throw"));
    const side = telemetry.team(teamId);
    expect([side.offered, side.chosen]).toEqual([
      { "throw-teammate": 2, "throw-teammate:kick": 2 },
      { "throw-teammate": 1, "throw-teammate:kick": 1 },
    ]);
  });

  it.each([
    { skills: [SkillType.KICK_TEAM_MATE], key: "declare:throwTeamMate:kick" },
    { skills: [SkillType.THROW_TEAM_MATE], key: "declare:throwTeamMate" },
    { skills: [SkillType.KICK_TEAM_MATE, SkillType.THROW_TEAM_MATE], key: "declare:throwTeamMate" },
  ])("counts a team-mate declaration as $key when the player's skills are $skills", ({ skills, key }) => {
    const game = simGame();
    const telemetry = watchMatch(game);
    const team = game.ctx.teams[0];
    const declarations = team.players.map((player) => {
      player.skills = skills.map((skill) => getSkill(skill));
      return teamMateDeclaration(player.id);
    });
    const point: DecisionPoint = { teamId: team.id, phase: GamePhase.PLAY, pending: null, candidates: declarations };
    for (const candidate of declarations) telemetry.decided(point, candidate);
    expect(telemetry.team(team.id).chosen).toEqual({ [key]: team.players.length });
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

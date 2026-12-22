import { fixtureValue } from "../../testing/fixtureValue";
import { describe, expect, it } from "vitest";
import { EventBus } from "../../services/EventBus";
import {
  type Player,
  PlayerStatus,
  type PlayerStats,
} from "../../types/Player";
import { RosterName, type Team } from "../../types/Team";
import { GameEventNames } from "../../types/events";
import { MatchStats } from "./MatchStats";

const baseStats: PlayerStats = { MA: 6, ST: 3, AG: 3, PA: 4, AV: 9 };

function player(id: string, teamId: string): Player {
  return {
    id,
    playerName: id,
    positionName: "Lineman",
    number: 1,
    keywords: [],
    teamId,
    stats: { ...baseStats },
    baseStats: { ...baseStats },
    skills: [],
    primary: [],
    secondary: [],
    spp: 0,
    level: 0,
    playerKind: "roster",
    advancements: [],
    characteristicAdvances: {},
    status: PlayerStatus.RESERVE,
    injuries: [],
    hasActed: false,
    cost: 50_000,
    teamValue: 0,
  };
}

function team(
  id: string,
  players: Player[],
  rosterName: RosterName = RosterName.HUMAN
): Team {
  return { id, players, rosterName } as Team;
}

describe("MatchStats — concession bookkeeping (no artificial touchdown)", () => {
  it("assigning a concession-awarded touchdown grants SPP without inflating the touchdown statistic", () => {
    const eventBus = new EventBus();
    const scorer = player("p1", "team-1");
    const teams = [team("team-1", [scorer]), team("team-2", [])];
    const stats = new MatchStats(eventBus, teams, true);
    eventBus.emit(GameEventNames.PlayerActivated, "p1");

    stats.assignAwardedTouchdown("p1");

    const summary = stats.summary(teams.flatMap((t) => t.players));
    const entry = fixtureValue(summary.players.find((p) => p.playerId === "p1"));
    expect(entry.touchdowns).toBe(0);
    expect(entry.awardedTouchdownSpp).toBe(1);
    expect(entry.sppEarned).toBe(3);
  });

  it("zeroes the conceding team's SPP consistently across repeated summary() calls (idempotent across rerender/resume)", () => {
    const eventBus = new EventBus();
    const p1 = player("p1", "team-1");
    const p2 = player("p2", "team-2");
    const teams = [team("team-1", [p1]), team("team-2", [p2])];
    const stats = new MatchStats(eventBus, teams, true);
    eventBus.emit(GameEventNames.PlayerActivated, "p1");
    eventBus.emit(GameEventNames.PlayerActivated, "p2");
    eventBus.emit(GameEventNames.PassCompleted, {
      playerId: "p1",
      catcherId: "p1",
      action: "pass",
      position: { x: 0, y: 0 },
    });
    eventBus.emit(GameEventNames.PassCompleted, {
      playerId: "p2",
      catcherId: "p2",
      action: "pass",
      position: { x: 0, y: 0 },
    });

    stats.applySpp(teams, "team-1");

    for (let i = 0; i < 3; i++) {
      const summary = stats.summary(teams.flatMap((t) => t.players));
      expect(summary.players.find((p) => p.playerId === "p1")?.sppEarned).toBe(
        0
      );
      expect(summary.players.find((p) => p.playerId === "p2")?.sppEarned).toBe(
        1
      );
    }
    expect(p1.spp).toBe(0);
    expect(p2.spp).toBe(1);
  });

  it("throws rather than re-crediting SPP on a second applySpp call", () => {
    const eventBus = new EventBus();
    const p1 = player("p1", "team-1");
    const teams = [team("team-1", [p1]), team("team-2", [])];
    const stats = new MatchStats(eventBus, teams, true);
    expect(stats.applied).toBe(false);

    stats.applySpp(teams);
    expect(stats.applied).toBe(true);
    expect(() => stats.applySpp(teams)).toThrow(
      "Match SPP has already been applied"
    );
  });

  it("restoreState preserves the applied flag and conceding team so summary() stays idempotent after a reload", () => {
    const eventBus = new EventBus();
    const p1 = player("p1", "team-1");
    const teams = [team("team-1", [p1]), team("team-2", [])];
    const stats = new MatchStats(eventBus, teams, true);
    eventBus.emit(GameEventNames.PlayerActivated, "p1");
    eventBus.emit(GameEventNames.PassCompleted, {
      playerId: "p1",
      catcherId: "p1",
      action: "pass",
      position: { x: 0, y: 0 },
    });
    stats.applySpp(teams, "team-1");
    const snapshot = stats.captureState();

    const restored = new MatchStats(new EventBus(), teams, true);
    restored.restoreState(snapshot);

    expect(restored.applied).toBe(true);
    const summary = restored.summary(teams.flatMap((t) => t.players));
    expect(summary.players.find((p) => p.playerId === "p1")?.sppEarned).toBe(0);
  });
});

describe("MatchStats — Brawlin' Brutes", () => {
  it("pays a Brawlin' Brutes team 3 SPP a Casualty and 2 a Touchdown", () => {
    const eventBus = new EventBus();
    const dwarf = player("p1", "team-1");
    const human = player("p2", "team-2");
    const teams = [
      team("team-1", [dwarf], RosterName.DWARF),
      team("team-2", [human]),
    ];
    const stats = new MatchStats(eventBus, teams, true);
    for (const [causer, victim] of [
      [dwarf, human],
      [human, dwarf],
    ]) {
      for (let i = 0; i < 2; i++) {
        eventBus.emit(GameEventNames.PlayerCasualtyInflicted, {
          causerId: fixtureValue(causer).id,
          victimId: fixtureValue(victim).id,
          cause: "block",
          sppEligible: true,
        });
      }
      eventBus.emit(GameEventNames.Touchdown, {
        teamId: fixtureValue(causer).teamId,
        score: 1,
        scorerId: fixtureValue(causer).id,
      });
    }

    stats.applySpp(teams);

    expect(dwarf.spp).toBe(8);
    expect(human.spp).toBe(7);
  });
});

describe("MatchStats — who took part", () => {
  it("counts the players on the pitch at kick-off, not one taken off again during setup", () => {
    const eventBus = new EventBus();
    const [starter, swapped] = [player("p1", "team-1"), player("p2", "team-1")];
    const stats = new MatchStats(eventBus, [team("team-1", [starter, swapped])], true);
    eventBus.emit(GameEventNames.PlayerPlaced, { playerId: "p2", x: 4, y: 4 });
    eventBus.emit(GameEventNames.PlayerRemoved, "p2");
    starter.gridPosition = { x: 4, y: 4 };
    eventBus.emit(GameEventNames.KickoffStarted, undefined);
    expect(stats.getEligibleMvpPlayers("team-1")).toEqual(["p1"]);
  });
});

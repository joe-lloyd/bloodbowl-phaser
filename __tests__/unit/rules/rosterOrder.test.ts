import { describe, expect, it } from "vitest";
import { rosterSlotNumbers, slidePlayer } from "../../../src/game/rules/rosterOrder";
import type { Team } from "../../../src/types/Team";
import { TeamBuilder } from "../../utils/test-builders";

function rosterWith(numbers: number[]): Team {
  const team = new TeamBuilder().withPlayers(numbers.length).build();
  team.players = team.players.map((player, index) => ({
    ...player,
    id: `p${String(numbers[index])}`,
    number: numbers[index] ?? 0,
  }));
  return team;
}

const byNumber = (team: Team, players: Team["players"]) =>
  rosterSlotNumbers(team).map(
    (number) => players.find((player) => player.number === number)?.id ?? "-"
  );

describe("sliding a player to another shirt number", () => {
  it("moves a player down and shifts everyone between up by one", () => {
    const team = rosterWith([1, 2, 3, 4, 5]);
    const moved = slidePlayer(team, 1, 4);
    expect(byNumber(team, moved).slice(0, 5)).toEqual(["p2", "p3", "p4", "p1", "p5"]);
  });

  it("moves a player up and shifts everyone between down by one", () => {
    const team = rosterWith([1, 2, 3, 4, 5]);
    const moved = slidePlayer(team, 5, 2);
    expect(byNumber(team, moved).slice(0, 5)).toEqual(["p1", "p5", "p2", "p3", "p4"]);
  });

  it("shifts empty slots along with the players", () => {
    const team = rosterWith([1, 2, 4, 5]);
    const moved = slidePlayer(team, 5, 1);
    expect(byNumber(team, moved).slice(0, 5)).toEqual(["p5", "p1", "p2", "-", "p4"]);
  });

  it("moves a player into an empty slot further down", () => {
    const team = rosterWith([1, 2, 3]);
    const moved = slidePlayer(team, 1, 9);
    expect(byNumber(team, moved).slice(0, 9)).toEqual(["p2", "p3", "-", "-", "-", "-", "-", "-", "p1"]);
  });

  it("leaves the roster alone when the player is dropped back on their own slot", () => {
    const team = rosterWith([1, 2, 3]);
    expect(slidePlayer(team, 2, 2)).toBe(team.players);
  });

  it("keeps a player numbered above the roster slots in the order", () => {
    const team = rosterWith([1, 2, 14]);
    expect(rosterSlotNumbers(team)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 14]);
    const moved = slidePlayer(team, 14, 1);
    expect(byNumber(team, moved).slice(0, 3)).toEqual(["p14", "p1", "p2"]);
  });

  it("does not touch players whose number stays the same", () => {
    const team = rosterWith([1, 2, 3, 4]);
    const moved = slidePlayer(team, 1, 2);
    expect(moved[2]).toBe(team.players[2]);
    expect(moved[3]).toBe(team.players[3]);
  });
});

import { describe, expect, it } from "vitest";
import {
  generatePlayOffs,
  generateRoundRobin,
  generateSingleElimination,
  placeSemiFinalLosers,
  recordTournamentResult,
  repairBracketLinkage,
  walkOverNext,
  withResultsFromFixtures,
} from "../../../src/competition/logic";
import type { CompetitionFixture, TournamentDoc } from "../../../src/competition/types";
import { fixtureValue } from "../../../src/testing/fixtureValue";
import { club, cup } from "../../utils/smallCompetitions";

const shape = (fixtures: readonly CompetitionFixture[]) =>
  fixtures.map(({ id, homeEntrantId, awayEntrantId, status }) => [id, homeEntrantId, awayEntrantId, status]);

const play = (tournament: TournamentDoc, fixtureId: string, [homeScore, awayScore]: readonly [number, number]) =>
  recordTournamentResult({ tournament, fixtureId, homeScore, awayScore });

describe("drawing a cup", () => {
  it("seeds three clubs by seed, whatever order they come in, and links every game", () => {
    expect(generateSingleElimination([club("c", 3), club("a", 1), club("b", 2)])).toEqual([
      {
        id: "round-1-match-1", round: 1, order: 1, homeEntrantId: "a", awayEntrantId: null, status: "complete",
        nextFixtureId: "round-2-match-1", nextSlot: "home",
        result: { homeScore: 0, awayScore: 0, winnerEntrantId: "a", completedAt: 0, bye: true },
      },
      {
        id: "round-1-match-2", round: 1, order: 2, homeEntrantId: "b", awayEntrantId: "c", status: "ready",
        nextFixtureId: "round-2-match-1", nextSlot: "away",
      },
      {
        id: "round-2-match-1", round: 2, order: 1, homeEntrantId: "a", awayEntrantId: null, status: "scheduled",
        sourceFixtureIds: ["round-1-match-1", "round-1-match-2"],
      },
    ]);
  });

  it("gives a free pass in the first round only: the first seed waits for the one real game", () => {
    const drawn = cup(["a", "b", "c", "d", "e"]);
    expect(shape(drawn.fixtures)).toEqual([
      ["round-1-match-1", "a", null, "complete"],
      ["round-1-match-2", "d", "e", "ready"],
      ["round-1-match-3", "b", null, "complete"],
      ["round-1-match-4", "c", null, "complete"],
      ["round-2-match-1", "a", null, "scheduled"],
      ["round-2-match-2", "b", "c", "ready"],
      ["round-3-match-1", null, null, "scheduled"],
    ]);
    expect(shape(play(drawn, "round-1-match-2", [0, 1]).fixtures)[4]).toEqual(["round-2-match-1", "a", "e", "ready"]);
  });

  it("draws a round robin with each club at home and away in turn", () => {
    const fixtures = generateRoundRobin([club("a", 1), club("b", 2), club("c", 3), club("d", 4)]);
    expect(fixtures.map(({ id, round, order, homeEntrantId, awayEntrantId }) => [id, round, order, homeEntrantId, awayEntrantId])).toEqual([
      ["round-1-match-1", 1, 1, "a", "d"],
      ["round-1-match-2", 1, 2, "c", "b"],
      ["round-2-match-1", 2, 1, "c", "a"],
      ["round-2-match-2", 2, 2, "d", "b"],
      ["round-3-match-1", 3, 1, "a", "b"],
      ["round-3-match-2", 3, 2, "d", "c"],
    ]);
  });

  it.each([
    { name: "a cup of one", draw: () => generateSingleElimination([club("a", 1)]), refusal: /at least two/ },
    { name: "a round robin of one", draw: () => generateRoundRobin([club("a", 1)]), refusal: /at least two/ },
    { name: "play-offs of three", draw: () => generatePlayOffs([club("a", 1), club("b", 2), club("c", 3)]), refusal: /exactly four/ },
  ])("refuses $name", ({ draw, refusal }) => {
    expect(draw).toThrow(refusal);
  });

  it("puts back the links an old cup was saved without, and leaves a whole one alone", () => {
    const whole = cup(["a", "b", "c", "d", "e", "f", "g", "h"]).fixtures;
    const old = structuredClone(whole);
    for (const fixture of old) {
      delete fixture.nextFixtureId;
      delete fixture.nextSlot;
      delete fixture.sourceFixtureIds;
    }
    expect(repairBracketLinkage(old)).toBe(true);
    expect(old).toEqual(whole);
    expect(repairBracketLinkage(old)).toBe(false);
    expect(old).toEqual(whole);
    expect(repairBracketLinkage([])).toBe(false);
  });

  it.each<{ missing: string; forget: (fixture: CompetitionFixture) => void }>([
    { missing: "the games before it", forget: (fixture) => { delete fixture.sourceFixtureIds; } },
    { missing: "the game after it", forget: (fixture) => { delete fixture.nextFixtureId; } },
  ])("puts back only $missing when only that link is gone", ({ forget }) => {
    const whole = cup(["a", "b", "c", "d"]).fixtures;
    const old = structuredClone(whole);
    for (const fixture of old) forget(fixture);
    expect(repairBracketLinkage(old)).toBe(true);
    expect(old).toEqual(whole);
  });
});

const FOUR = ["a", "b", "c", "d"];
const clubs = FOUR.map((id, index) => club(id, index + 1));
const playOffs = (): TournamentDoc => ({ ...cup(FOUR), fixtures: generatePlayOffs(clubs) });
const afterSemis = () => play(play(playOffs(), "round-1-match-1", [2, 0]), "round-1-match-2", [0, 1]);
const emptyThirdPlace = (fixture: CompetitionFixture): CompetitionFixture =>
  fixture.thirdPlace ? { ...fixture, homeEntrantId: null, awayEntrantId: null, status: "scheduled" } : fixture;

const withdraw = (tournament: TournamentDoc, ids: readonly string[]): TournamentDoc => ({
  ...tournament,
  entrants: tournament.entrants.map((entrant) => (ids.includes(entrant.id) ? { ...entrant, withdrawn: true } : entrant)),
});
const closedGames = ({ fixtures }: { fixtures: readonly CompetitionFixture[] }) => fixtures.filter(({ status }) => status === "complete");

describe("play-offs with a third-place game", () => {
  it("sends the winners to the final and the losers to the third-place game, and crowns only the final's winner", () => {
    const semis = afterSemis();
    expect(shape(semis.fixtures).slice(2)).toEqual([
      ["round-2-match-1", "a", "c", "ready"],
      ["third-place", "d", "b", "ready"],
    ]);
    const third = play(semis, "third-place", [3, 1]);
    expect([third.championEntrantId, third.status]).toEqual([undefined, "active"]);
    const final = play(third, "round-2-match-1", [0, 2]);
    expect([final.championEntrantId, final.status]).toEqual(["c", "complete"]);
    expect(withResultsFromFixtures(final)).toMatchObject({ championEntrantId: "c", status: "complete" });
  });

  it("places the losers of a save made before the third-place game filled itself", () => {
    const semis = afterSemis();
    const placed = fixtureValue(placeSemiFinalLosers({ ...semis, fixtures: semis.fixtures.map((fixture) => emptyThirdPlace(fixture)) }));
    expect(shape(placed.fixtures)[3]).toEqual(["third-place", "d", "b", "ready"]);
    expect(placeSemiFinalLosers(placed)).toBeNull();
    expect(placeSemiFinalLosers(playOffs())).toBeNull();
  });
});

describe("a club that withdrew", () => {
  it("gives its opponent the game and the next one, and closes nothing else", () => {
    const next = fixtureValue(walkOverNext(withdraw(cup(FOUR), ["d"])));
    expect(shape(next.fixtures)).toEqual([
      ["round-1-match-1", "a", "d", "complete"],
      ["round-1-match-2", "b", "c", "ready"],
      ["round-2-match-1", "a", null, "scheduled"],
    ]);
    expect(next.fixtures[0]?.result).toMatchObject({ homeScore: 0, awayScore: 0, winnerEntrantId: "a", walkover: { withdrawnEntrantIndex: 3 } });
    expect(walkOverNext(next)).toBeNull();
  });

  it("closes the earliest open game first, and the away club wins when both withdrew", () => {
    const roundRobin: TournamentDoc = { ...cup(FOUR), format: "round-robin", fixtures: generateRoundRobin(clubs).reverse() };
    const first = fixtureValue(walkOverNext(withdraw(roundRobin, ["a", "d"])));
    expect(closedGames(first)).toMatchObject([
      { id: "round-1-match-1", homeEntrantId: "a", result: { winnerEntrantId: "d", walkover: { withdrawnEntrantIndex: 0 } } },
    ]);
    const second = fixtureValue(walkOverNext(first));
    expect(closedGames(second).map(({ id }) => id)).toEqual(["round-2-match-1", "round-1-match-1"]);
  });
});

import { expect, it } from "vitest";
import { storedCareer, type Career } from "../../src/boundary/career";
import type { ActTwo } from "../../src/boundary/careerActTwo";
import { createComputerMatch } from "../../src/network/ComputerMatch";
import { EventBus } from "../../src/services/EventBus";
import { ServiceContainer } from "../../src/services/ServiceContainer";
import { RosterName } from "../../src/types/Team";
import { closeShift, dayPlaces, loadVan } from "../../src/ui/career/act2/belongings";
import { applyCup, cupTeams, rescues } from "../../src/ui/career/act2/cup";
import { pavement } from "../../src/ui/career/act2/pavement";
import { advance, comingFixture, nextStep } from "../../src/ui/career/act2/script";
import { finish } from "../../src/ui/career/drives";
import { clubPlayer } from "../utils/clubPlayer";

const run: Career = { name: "Renn", club: "Rags", origin: "Human", talent: "Dodge", crew: RosterName.HUMAN, results: [] };
const ash = clubPlayer(3, { name: "Ash", cast: "ash" });

function season(scores: [number, number][] = [], extra: Partial<ActTwo> = {}): ActTwo {
  return { step: 0, at: "4:cup", act: 4, club: [ash, ...[2, 4, 5, 6, 7, 8].map(number => clubPlayer(number)), clubPlayer(11, { out: 1 })], lost: [],
    fixtures: scores.map(([us, them], i) => ({ opponent: "Club " + String(i), us, them, home: false })),
    deck: { order: [], board: [], gone: [], kin: {} }, crowns: 5, rentPaid: 70, supporters: 40, flags: { tam: "signed", kit: "sent" }, ground: { towpath: 2, roof: "done", treatment: true }, ...extra };
}

const teams = ["Rags", "Riveters", "Kiln Men", "Crown"].map((name, i) => ({ id: "t" + String(i), name }));

it("places Low Ward on points, shares a tied place and rests the injured", () => {
  const after = applyCup(season(), { teams, score: { t0: 1, t1: 2 }, points: { t0: 14, t1: 20, t2: 14, t3: 3 } }, "t0");
  expect(after.cup).toEqual({ place: 2, rows: [{ club: "Riveters", points: 20, touchdowns: 2 }, { club: "Rags", points: 14, touchdowns: 1 }, { club: "Kiln Men", points: 14, touchdowns: 0 }, { club: "Crown", points: 3, touchdowns: 0 }] });
  expect([after.club.find(player => player.number === 11)?.out, after.crowns, after.fixtures]).toEqual([0, 5, []]);
  expect(storedCareer.parse({ ...run, actTwo: after }).actTwo).toEqual(after);
});

const win: [number, number] = [2, 0];
const draw: [number, number] = [1, 1];
const loss: [number, number] = [0, 1];

it.each<[number, [number, number][], number]>([
  [1, [win, draw, loss], 3],
  [1, [win, loss, loss], 2],
  [2, [win, draw, loss], 2],
  [3, [draw, draw, draw], 1],
  [4, [loss, loss, win], 0],
])("saves the right number of things for place %i", (place, scores, saves) => {
  expect(rescues(season(scores, { cup: { place, rows: [] } }))).toBe(saves);
});

it("loads what was not kept, and spends an unused save on one more player for the last shift", () => {
  const slip = season([win, draw, loss], { cup: { place: 2, rows: [] } });
  const both = loadVan(slip, ["boots", "roof", "treatment"]);
  const one = loadVan(slip, ["boots"]);
  expect([both.taken, dayPlaces(both), one.taken, dayPlaces(one)]).toEqual([["boots"], 2, ["roof", "treatment"], 3]);
  const closed = closeShift(both, ["p2", "p4", "p5", "p11"]);
  expect(closed.club.filter(player => player.nights).map(player => player.number)).toEqual([5, 6, 7, 8, 11]);
});

it("starts four sides at Crown with Kit in Crown’s", () => {
  const four = cupTeams(run, season());
  const match = createComputerMatch({ eventBus: new EventBus(), teams: four, humanTeamId: four[0].id, forecast: "Nice" });
  const state = ServiceContainer.getInstance().gameService.getState();
  expect([four.map(team => team.name), Object.keys(state.score).length, state.weather]).toEqual([["Rags", "Riveters", "Kiln Men", "Crown"], 4, "Nice"]);
  expect(four[3].players.filter(player => player.playerName === "Kit")).toHaveLength(1);
  match.close();
});

it("fills the pavement from the crowd, and counts holding the ball as a win", () => {
  const closed = closeShift(season(), ["p2"]);
  const drive = pavement.drive(run, closed, 0);
  const { state } = drive.opening;
  expect([drive.teams[0].players.map(player => player.playerName), state.weather]).toEqual([["Ash", "Player 2", "Mrs Dray", "Dray"], "Snow"]);
  expect(finish(drive, state).side).toBe("us");
  expect(pavement.settle(closed, "won").flags.boat).toBe("free");
});

it("looks no further than the cup or the end of the act for the next opponent", () => {
  const ahead = ["4:week:3", "4:week:4", "4:slip", "3:up"].map(at => comingFixture(season([], { at }))?.club.name);
  expect(ahead).toEqual(["Riveters", undefined, undefined, undefined]);
});

it("runs from the cup to the end of the act", () => {
  let two = season();
  const titles = Array.from({ length: 8 }, () => {
    const title = nextStep(two)?.title;
    two = advance(two);
    return title;
  });
  expect(titles).toEqual(["The closing cup", "The placing slip", "The van", "The closing shift", "The name", "The pavement", "Counting", "Struck off"]);
});

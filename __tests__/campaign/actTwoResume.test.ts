import { afterEach, expect, it, vi } from "vitest";
import { actTwoSchema, type ActTwo } from "../../src/boundary/careerActTwo";
import { createComputerMatch } from "../../src/network/ComputerMatch";
import { setActiveOnlineMatch } from "../../src/network/OnlineMatch";
import { EventBus } from "../../src/services/EventBus";
import { ServiceContainer } from "../../src/services/ServiceContainer";
import { fixtureValue } from "../../src/testing/fixtureValue";
import { GameEventNames } from "../../src/types/events";
import { GamePhase } from "../../src/types/GameState";
import { RosterName } from "../../src/types/Team";
import { leagueFixtures } from "../../src/ui/career/act2/league";
import { matchInProgress, matchSlot } from "../../src/ui/career/act2/matchSlot";
import { clubTeam, clubTeamId, opponentTeam } from "../../src/ui/career/act2/teams";
import { confirmComputerPregame } from "../utils/computerPregame";

const run = { name: "Renn", club: "Low Ward Rags", crew: RosterName.HUMAN };
const names = ["Brass", "Ash", "Pip", "Wick", "Minn", "Cobb", "Thalen"];
const two: ActTwo = {
  step: 6, at: "fixture:1", crowns: 30, supporters: 30, rentPaid: 0, lost: [], flags: {},
  deck: { order: [], board: [], gone: [], kin: {} },
  club: names.map((name, i) => ({
    out: 0, promoted: false, skills: [], advancements: 0, spp: i,
    position: "Human Lineman", roster: RosterName.HUMAN, number: i + 2, name, id: name,
  })),
};

afterEach(() => {
  setActiveOnlineMatch(null);
  ServiceContainer.reset();
  localStorage.clear();
});

it("offers a fixture again until it is settled, only to the club that kicked off", async () => {
  const slot = matchSlot(null);
  const teams = [clubTeam(run, two, clubTeamId(run, two)), opponentTeam(fixtureValue(leagueFixtures[0]), two)] as const;
  const match = createComputerMatch({
    eventBus: new EventBus(), teams, humanTeamId: teams[0].id, progressionEnabled: true, pace: 0,
    autosave: { difficulty: "standard", slot, keepsFullTime: true },
  });
  expect(matchInProgress(null, run, two)).toBeUndefined();
  await confirmComputerPregame(match);
  await vi.waitFor(() => { expect(slot.read()).not.toBeNull(); }, { timeout: 5000 });
  ServiceContainer.getInstance().gameService.getState().phase = GamePhase.GAME_OVER;
  match.close();

  const reloaded = actTwoSchema.parse(two);
  expect(matchInProgress(null, run, reloaded)?.teams[1].name).toBe("Ink Eaters");
  expect(matchInProgress(null, run, { ...two, crowns: 12 })).toBeUndefined();
  expect(matchInProgress(null, run, { ...two, deck: { ...two.deck, order: ["docker"] } })).toBeUndefined();
  expect(matchInProgress("another-coach", run, two)).toBeUndefined();
  slot.write({ ...fixtureValue(slot.read()), teams: [clubTeam(run, two, clubTeamId(run, { ...two, at: "week:1" })), teams[1]] });
  expect(slot.read()?.teams[0].id).toBe(clubTeamId(run, { ...two, at: "week:1" }));
  expect(matchInProgress(null, run, { ...two, at: "week:1" })).toBeUndefined();
});

it("starts a match at the score it is given, with the coin still to toss", () => {
  const teams = [clubTeam(run, two, clubTeamId(run, two)), opponentTeam(fixtureValue(leagueFixtures[4]), two)] as const;
  const match = createComputerMatch({ eventBus: new EventBus(), teams, humanTeamId: teams[0].id, startingScore: { [teams[1].id]: 1 } });
  const service = ServiceContainer.getInstance().gameService;
  expect(service.getState().score).toEqual({ [teams[0].id]: 0, [teams[1].id]: 1 });
  expect(service.canCoinFlip()).toBe(true);
  match.close();
});

it("rolls the weather it forecast at the start, and nothing after that", async () => {
  const teams = [clubTeam(run, two, clubTeamId(run, two)), opponentTeam(fixtureValue(leagueFixtures[1]), two)] as const;
  const match = createComputerMatch({ eventBus: new EventBus(), teams, humanTeamId: teams[0].id, pace: 0, gameType: "beach-bowl", venue: "beach", forecast: "Very Sunny" });
  const rolls: { rollType: string; value: unknown }[] = [];
  ServiceContainer.getInstance().eventBus.on(GameEventNames.DiceRoll, ({ rollType, value }) => { rolls.push({ rollType, value }); });
  await confirmComputerPregame(match);
  const state = ServiceContainer.getInstance().gameService.getState();
  expect([state.weather, state.forecast]).toEqual(["Very Sunny", undefined]);
  expect(rolls.filter(roll => roll.rollType === "Weather")).toEqual([{ rollType: "Weather", value: [2, 1] }]);
  match.close();
});

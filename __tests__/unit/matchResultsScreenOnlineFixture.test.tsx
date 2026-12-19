import { act } from "react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { describe, expect, it } from "vitest";
import { fixtureValue } from "../../src/testing/fixtureValue";
import { MatchResultsScreen } from "../../src/ui/components/hud/MatchResultsScreen";
import {
  type OnlineMatch,
  setActiveOnlineMatch,
} from "../../src/network/OnlineMatch";
import { getCompetition } from "../../src/competition/repository";
import { loadTeams, saveTeams } from "../../src/game/managers/TeamManager";
import { serializeGameState } from "../../src/headless/serialization";
import type { CommandResponse } from "../../src/headless/protocol";
import type { ServiceContainer } from "../../src/services/ServiceContainer";
import type { Team } from "../../src/types/Team";
import { leagueOf, resultsHarness, setup } from "./matchResultsScreenHarness";
import {
  activateBothTeams,
  pressLabeled,
  rollEveryMvp,
} from "../utils/matchResultsActions";

type Seat = Pick<OnlineMatch, "role" | "myTeamId" | "opponentName">;

const stopListening = () => undefined;

function seatOnline(services: ServiceContainer, teams: [Team, Team], seat: Seat): void {
  const answered = (): Promise<CommandResponse> =>
    Promise.resolve({
      ok: true,
      events: [],
      snapshot: serializeGameState(services.gameService.getState(), teams),
      pendingDecision: null,
    });
  const match: OnlineMatch = {
    kind: "online",
    code: "ABC123",
    ...seat,
    coachName: () => undefined,
    teams,
    mayAct: () => true,
    waitingLabel: () => "",
    pendingDecision: () => null,
    decidingTeamId: () => null,
    run: answered,
    sendChat: () => undefined,
    onChatMessage: () => stopListening,
    chatHistory: () => [],
    onFatalError: () => stopListening,
    saveState: () => undefined,
    setClockPaused: () => undefined,
    runProgressionCommand: (command) => {
      if (command.type === "award-mvp")
        services.matchStats.awardMvp(command.teamId, command.nominatedPlayerIds, 1);
      return answered();
    },
    close: () => undefined,
  };
  setActiveOnlineMatch(match);
}

function otherCoachRolled(services: ServiceContainer, team: Team): void {
  services.matchStats.awardMvp(team.id, [fixtureValue(team.players[0]).id], 1);
}

describe("MatchResultsScreen after an online competition fixture", () => {
  const h = resultsHarness();

  async function renderFixture(fixtureId: string): Promise<void> {
    await act(async () => {
      h.root.render(
        <MemoryRouter initialEntries={["/online/play/ABC123"]}>
          <Routes>
            <Route
              path="/online/play/:code"
              element={
                <MatchResultsScreen
                  visible
                  leaveTo="/leagues/season-1"
                  fixtureContext={{ competitionType: "league", competitionId: "season-1", fixtureId }}
                />
              }
            />
            <Route path="/leagues/:id" element={<p>The league page</p>} />
          </Routes>
        </MemoryRouter>
      );
      await Promise.resolve();
    });
  }

  it("keeps the SPP of the team the guest played when the host owns both fixture teams", async () => {
    localStorage.clear();
    const { services, state, team1, team2 } = setup(true);
    const league = await leagueOf([team1, team2]);
    const fixtureId = fixtureValue(league.fixtures[0]).id;
    state.score["team-1"] = 1;
    state.score["team-2"] = 0;
    activateBothTeams(services, team1, team2);
    seatOnline(services, [team1, team2], { role: "host", myTeamId: "team-1", opponentName: "Dad" });
    otherCoachRolled(services, team2);
    try {
      await renderFixture(fixtureId);
      await rollEveryMvp(h.container);
      await pressLabeled(h.container, "Confirm and assign SPP");

      const played = fixtureValue(loadTeams().find((team) => team.id === "team-2"));
      expect(played).toMatchObject({
        losses: 1,
        recordedFixtureIds: [`season-1:${fixtureId}`],
      });
      expect(fixtureValue(played.players[0]).spp).toBeGreaterThan(0);
    } finally {
      setActiveOnlineMatch(null);
    }
  });

  it("lets a guest who owns neither team leave without recording the result or keeping a copy of a team", async () => {
    localStorage.clear();
    const { services, team1, team2 } = setup(true);
    const league = await leagueOf([team1, team2]);
    await saveTeams([]);
    activateBothTeams(services, team1, team2);
    seatOnline(services, [team1, team2], { role: "guest", myTeamId: "team-2", opponentName: "Joe" });
    otherCoachRolled(services, team1);
    try {
      await renderFixture(fixtureValue(league.fixtures[0]).id);
      expect(h.container.textContent).toContain("Joe records this result in the competition.");

      await rollEveryMvp(h.container);
      await pressLabeled(h.container, "Confirm and assign SPP");
      await pressLabeled(h.container, "Back to the competition");

      expect(h.container.textContent).toBe("The league page");
      expect(loadTeams()).toEqual([]);
      const stored = await getCompetition("league", "season-1");
      expect(fixtureValue(stored?.fixtures[0]).status).toBe("ready");
    } finally {
      setActiveOnlineMatch(null);
    }
  });
});

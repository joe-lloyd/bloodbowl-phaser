import { fixtureValue } from "../../src/testing/fixtureValue";
import { beforeEach, describe, expect, it } from "vitest";

import { createCompetition } from "../../src/competition/create";
import {
  createComputerTeamFromTemplate,
  getComputerTeamTemplates,
} from "../../src/competition/computerTeamTemplates";
import {
  simulatableFixtures,
  simulateFixture,
} from "../../src/competition/simulateFixture";
import { getTeamById } from "../../src/game/managers/TeamManager";
import type { HeadlessGame } from "../../src/headless/HeadlessGame";
import { createReadyMadeTeam } from "../../src/simulation/lineups";
import { calculateTeamValue, RosterName, type Team } from "../../src/types/Team";

beforeEach(() => {
  localStorage.clear();
});

const veteranIds = (team: Team) =>
  team.players.filter((player) => player.veteran).map((player) => player.id);

describe("a Street Bowl tournament of computer teams", () => {
  it("drafts every computer team to Street Bowl rules and plays on the street", async () => {
    const templates = getComputerTeamTemplates({ gameType: "street-bowl" });
    const [first, second] = templates;
    const cup = await createCompetition({
      type: "tournament",
      name: "Cobble Cup",
      gameType: "street-bowl",
      organizerUid: null,
      entrants: [first, second].map((template) => ({
        computerTemplateId: fixtureValue(template).id,
      })),
    });
    expect(cup.gameType).toBe("street-bowl");

    const teams = cup.entrants.map((entrant) =>
      fixtureValue(getTeamById(entrant.teamId))
    );
    expect(teams.map((team) => team.gameType)).toEqual([
      "street-bowl",
      "street-bowl",
    ]);
    expect(
      teams.flatMap((team) => team.players.filter((player) => player.veteran))
    ).toEqual([]);
    expect(teams.map((team) => team.apothecary)).toEqual([false, false]);

    let game: HeadlessGame | undefined;
    const outcome = await simulateFixture(
      cup,
      fixtureValue(simulatableFixtures(cup)[0]).id,
      {
        seed: 5,
        inspect: (inspected) => (game = inspected),
      }
    );
    const state = fixtureValue(game).ctx.gameService.getState();
    expect([state.gameType, state.venue]).toEqual(["street-bowl", "street"]);
    expect(outcome.fixture.status).toBe("complete");
    expect(outcome.recording.findings).toEqual([]);
  }, 60_000);
});

describe("entering a competition with a game type", () => {
  it("lets a Sevens team bring its Veteran into a Beach Bowl league (BB-D4)", async () => {
    const sevens = createReadyMadeTeam(RosterName.HUMAN, "Sevens side", 0xaa2222);
    const [template] = getComputerTeamTemplates({ gameType: "beach-bowl" });
    const league = await createCompetition({
      type: "league",
      name: "Sand Season",
      gameType: "beach-bowl",
      organizerUid: null,
      entrants: [
        { team: sevens, ownerUid: null },
        { computerTemplateId: fixtureValue(template).id },
      ],
    });
    const entrant = fixtureValue(league.entrants.find((candidate) => candidate.name === "Sevens side"));
    const sevensVeterans = veteranIds(sevens);

    expect(sevensVeterans.length).toBeGreaterThan(0);
    expect(league.gameType).toBe("beach-bowl");
    expect(veteranIds(fixtureValue(getTeamById(entrant.teamId)))).toEqual(sevensVeterans);
  });

  it("builds every Gutter Bowl computer team within the 750,000 budget", () => {
    const values = getComputerTeamTemplates({ gameType: "gutter-bowl" }).map((template) =>
      calculateTeamValue(createComputerTeamFromTemplate(template.id, { gameType: "gutter-bowl" }))
    );

    expect(values.length).toBeGreaterThan(0);
    expect(Math.max(...values)).toBeLessThanOrEqual(750_000);
  });
});

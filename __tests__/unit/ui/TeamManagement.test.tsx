import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { TeamManagement } from "../../../src/ui/components/pages/TeamManagement";
import { getTeamById, saveTeams } from "../../../src/game/managers/TeamManager";
import { fixtureValue } from "../../../src/testing/fixtureValue";
import { TeamBuilder as TeamTestBuilder } from "../../utils/test-builders";
import { calculateTeamValue } from "../../../src/types/Team";
import { teamGameTypeLabel } from "../../../src/game/rules/draftRules";

describe("TeamManagement overview card", () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    localStorage.clear();
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
  });

  afterEach(async () => {
    await act(async () => {
      root.unmount();
    });
    container.remove();
    localStorage.clear();
  });

  it("shows each team as a card that opens its team page", async () => {
    const team = new TeamTestBuilder()
      .withName("The Overview Orcs")
      .withPlayers(3)
      .withTreasury(60_000)
      .withStats(4, 1, 2)
      .build();
    saveTeams([team]);

    await act(async () => {
      root.render(
        <MemoryRouter>
          <TeamManagement />
        </MemoryRouter>
      );
    });

    const stored = fixtureValue(getTeamById(team.id));
    const value = Math.round(calculateTeamValue(stored) / 1000);
    const card = container.querySelector(':scope [data-testid="team-card"]');
    const link = card?.querySelector(":scope a");
    expect(link?.getAttribute("href")).toBe(`/build-team/${team.id}`);
    expect(link?.textContent).toContain(
      `The Overview Orcs${team.rosterName} · ${teamGameTypeLabel(team)} · ${String(value)}k`
    );
  });

  it("leaves clubs out of the Teams list, since they live under Clubs", async () => {
    const team = new TeamTestBuilder().withName("Plain Team").withPlayers(3).build();
    const club = new TeamTestBuilder().withName("Which Witch Is Which").withPlayers(3).build();
    club.club = {};
    await saveTeams([team, club]);

    act(() => {
      root.render(
        <MemoryRouter>
          <TeamManagement />
        </MemoryRouter>
      );
    });

    const names = [...container.querySelectorAll(':scope [data-testid="team-card"]')].map(
      (card) => card.textContent
    );
    expect(names.some((name) => name.includes("Plain Team"))).toBe(true);
    expect(names.some((name) => name.includes("Which Witch Is Which"))).toBe(false);
  });

  it("does not render the Career statistics block", async () => {
    const team = new TeamTestBuilder()
      .withName("The Overview Orcs")
      .withPlayers(3)
      .build();
    saveTeams([team]);

    await act(async () => {
      root.render(
        <MemoryRouter>
          <TeamManagement />
        </MemoryRouter>
      );
    });

    expect(container.textContent).not.toContain("Career statistics");
  });

  it("shows an advancement-mode pill for a team with a mode set", async () => {
    const team = new TeamTestBuilder()
      .withName("The Matched Play Marauders")
      .withPlayers(3)
      .build();
    team.advancementMode = "matched-play";
    saveTeams([team]);

    await act(async () => {
      root.render(
        <MemoryRouter>
          <TeamManagement />
        </MemoryRouter>
      );
    });

    expect(container.textContent).toContain("Matched Play");
  });

  it("shows no advancement-mode pill for a team without a mode", async () => {
    const team = new TeamTestBuilder()
      .withName("The Modeless Marauders")
      .withPlayers(3)
      .build();
    delete team.advancementMode;
    saveTeams([team]);

    await act(async () => {
      root.render(
        <MemoryRouter>
          <TeamManagement />
        </MemoryRouter>
      );
    });

    expect(container.querySelector('[title="Advancement mode"]')).toBeNull();
  });
});

import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ClubHub } from "../../../src/ui/components/club/ClubHub";
import { loadTeams, saveTeams } from "../../../src/game/managers/TeamManager";
import { fixtureValue } from "../../../src/testing/fixtureValue";
import { TeamBuilder as TeamTestBuilder } from "../../utils/test-builders";

describe("deleting a club", () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    localStorage.clear();
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => {
      root.unmount();
    });
    container.remove();
    localStorage.clear();
    vi.unstubAllGlobals();
  });

  it("removes the club from its card on the Clubs page", async () => {
    const club = new TeamTestBuilder().withName("Which Witch Is Which").withPlayers(3).build();
    club.club = {};
    await saveTeams([club]);
    vi.stubGlobal("confirm", () => true);

    act(() => {
      root.render(
        <MemoryRouter>
          <ClubHub />
        </MemoryRouter>
      );
    });
    const button = fixtureValue(
      container.querySelector<HTMLButtonElement>(':scope button[aria-label="Delete team"]')
    );
    await act(async () => {
      button.click();
      await Promise.resolve();
    });

    expect(loadTeams()).toEqual([]);
    expect(container.textContent).not.toContain("Which Witch Is Which");
  });
});

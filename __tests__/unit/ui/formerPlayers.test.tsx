import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { RosterPanel } from "../../../src/ui/components/club/RosterPanel";
import type { Team } from "../../../src/types/Team";
import { fixtureValue } from "../../../src/testing/fixtureValue";
import { TeamBuilder } from "../../utils/test-builders";

const ignore = () => undefined;

function click(element: Element) {
  act(() => {
    element.dispatchEvent(new MouseEvent("click", { bubbles: true }));
  });
}

describe("the Gone tab on the team page", () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => {
      root.unmount();
    });
    container.remove();
  });

  const render = (team: Team) => {
    act(() => {
      root.render(
        <MemoryRouter>
          <RosterPanel team={team} onFirePlayer={ignore} onReorderPlayers={ignore} onSquadsChange={ignore} />
        </MemoryRouter>
      );
    });
  };
  const tab = (label: string) =>
    fixtureValue([...container.querySelectorAll('[role="tab"]')].find((el) => el.textContent.startsWith(label)));

  it("shows no tabs while nobody has left the team", () => {
    render(new TeamBuilder().withPlayers(3).build());
    expect(container.querySelector('[role="tablist"]')).toBeNull();
  });

  it("lists dead and fired players under Gone, with a filter", () => {
    const team = new TeamBuilder().withPlayers(3).build();
    const [keep, dead, fired] = team.players;
    team.players = [fixtureValue(keep)];
    team.departed = [
      { player: fixtureValue(fired), reason: "fired", at: 1_700_000_000_000, refund: 50_000 },
      { player: fixtureValue(dead), reason: "died", at: 1_700_000_100_000, opponent: "Skavenblight Scramblers" },
    ];
    render(team);
    expect(tab("Gone").textContent).toBe("Gone 2");
    click(tab("Gone"));
    const cards = () => [...container.querySelectorAll('[data-testid="former-player"]')].map((card) => card.textContent);
    expect(cards()).toHaveLength(2);
    expect(cards()[0]).toContain("Killed vs Skavenblight Scramblers");
    expect(cards()[1]).toContain("Fired");
    expect(cards()[1]).toContain("50k back");
    const died = fixtureValue([...container.querySelectorAll("button")].find((button) => button.textContent === "Died"));
    click(died);
    expect(cards()).toHaveLength(1);
    click(tab("Players"));
    expect(container.querySelector('[data-testid="roster-row-1"]')).not.toBeNull();
  });
});

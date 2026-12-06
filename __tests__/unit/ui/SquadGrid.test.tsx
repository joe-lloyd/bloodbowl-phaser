import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { SquadGrid } from "../../../src/ui/components/club/SquadGrid";
import { TeamStatsOverview } from "../../../src/ui/components/TeamManagement/TeamStatsOverview";
import { setSquadMember } from "../../../src/game/rules/club";
import { type Team } from "../../../src/types/Team";
import { fixtureValue } from "../../../src/testing/fixtureValue";
import { TeamBuilder as TeamTestBuilder } from "../../utils/test-builders";

function clubWithStreetBench(): Team {
  const team = new TeamTestBuilder().withPlayers(8).withTreasury(40_000).build();
  team.club = {};
  setSquadMember(team, "street-bowl", { playerId: fixtureValue(team.players[0]).id, plays: false });
  return team;
}

describe("a club's team value", () => {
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

  const text = (testId: string) =>
    container.querySelector(`[data-testid="${testId}"]`)?.textContent;

  it("is shown for each squad", () => {
    act(() => {
      root.render(<SquadGrid team={clubWithStreetBench()} onChange={() => undefined} />);
    });
    expect(text("squad-value-sevens")).toBe("TV 400k");
    expect(text("squad-value-street-bowl")).toBe("TV 350k");
  });

  it("is left out of the club's overview, with its roster count", () => {
    act(() => {
      root.render(<TeamStatsOverview team={clubWithStreetBench()} />);
    });
    expect(container.textContent).toBe("Treasury40kRecord0-0-0");
  });
});

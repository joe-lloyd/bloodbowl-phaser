import { act } from "react";
import { type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { mountInto, unmountFrom } from "../../utils/reactMount";
import { SquadGrid } from "../../../src/ui/components/club/SquadGrid";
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
    ({ container, root } = mountInto());
  });

  afterEach(async () => {
    await unmountFrom(container, root);
  });

  const text = (testId: string) =>
    container.querySelector(`[data-testid="${testId}"]`)?.textContent;

  it("counts the whole squad while showing only players who change between formats", () => {
    act(() => {
      root.render(<SquadGrid team={clubWithStreetBench()} onChange={() => undefined} />);
    });
    expect(text("squad-value-sevens")).toBe("TV 400k");
    expect(text("squad-value-street-bowl")).toBe("TV 350k");
    const players = () => container.querySelectorAll('[data-testid^="squad-row-"]');
    expect(players()).toHaveLength(1);
    expect(players().item(0).getAttribute("data-testid")).toBe("squad-row-1");
    const showAll = fixtureValue([...container.querySelectorAll("button")].find((button) =>
      button.textContent === "Show all 8"
    ));
    act(() => { showAll.click(); });
    expect(players()).toHaveLength(8);
  });
});

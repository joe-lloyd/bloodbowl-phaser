import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { TeamBuilderActionBar } from "../../../src/ui/components/TeamBuilder/TeamBuilderActionBar";
import { foundClub } from "../../../src/game/rules/club";
import { RosterName, type Team } from "../../../src/types/Team";
import { TeamBuilder as TeamTestBuilder } from "../../utils/test-builders";

describe("TeamBuilderActionBar", () => {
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

  const barText = (team: Team) => {
    act(() => {
      root.render(
        <TeamBuilderActionBar
          team={team}
          postMatch={false}
          completion=""
          saving={false}
          saveError=""
          waitingForDevelopment={false}
          pendingMistakes={false}
          incomplete={false}
          hasNextTeam={false}
          returnLabel="Back to Clubs"
          onBack={() => undefined}
          onSave={() => undefined}
        />
      );
    });
    return container.textContent;
  };

  it("leaves a club's team value and player count to its squads", () => {
    expect(barText(foundClub("Reikland Reavers", RosterName.HUMAN))).toBe(
      "Back to ClubsSave Team"
    );
  });

  it("keeps the tally for a team outside a club", () => {
    expect(barText(new TeamTestBuilder().build())).toBe(
      "Back to Clubs0/11 PlayersTV 0kSave Team"
    );
  });
});

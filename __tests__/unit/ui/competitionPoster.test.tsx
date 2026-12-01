import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { generateSingleElimination } from "../../../src/competition/logic";
import type { CompetitionEntrant, TournamentDoc } from "../../../src/competition/types";
import { CompetitionPoster } from "../../../src/ui/components/competition/CompetitionPoster";

const entrants: CompetitionEntrant[] = ["Reavers", "Badgers", "Hammers"].map((name, index) => ({
  id: `local:${name}`,
  teamId: name,
  ownerUid: null,
  name,
  rosterName: "Human",
  seed: index + 1,
}));

function cup(): TournamentDoc {
  return {
    id: "cup",
    type: "tournament",
    format: "single-elimination",
    name: "Three Team Cup",
    organizerUid: null,
    participantUids: [],
    status: "active",
    entrants,
    fixtures: generateSingleElimination(entrants),
    standings: [],
    createdAt: 1,
    updatedAt: 1,
  };
}

describe("a tournament poster in round one", () => {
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

  it("shows a bye as a bye, not a 0–0 result", () => {
    act(() => {
      root.render(
        <MemoryRouter>
          <CompetitionPoster competition={cup()} onDelete={null} />
        </MemoryRouter>
      );
    });

    const rows = [...container.querySelectorAll(":scope .mn-mini-pair")].map((row) => row.textContent);
    expect(rows).toContain("Reaversbye");
    expect(rows.join(" ")).not.toContain("0–0");
  });
});

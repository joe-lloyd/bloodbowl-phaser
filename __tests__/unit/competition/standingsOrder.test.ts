import { describe, expect, it } from "vitest";
import { computeStandings } from "../../../src/competition/logic";
import type { CompetitionEntrant } from "../../../src/competition/types";

const entrant = (id: string, name: string): CompetitionEntrant => ({
  id,
  teamId: id,
  ownerUid: null,
  name,
  rosterName: "Orc",
  seed: 1,
});

describe("league standings order", () => {
  it("breaks a tie by name in English collation on every device", () => {
    const table = computeStandings([entrant("z", "Z"), entrant("a", "Äx")], []);

    expect(table.map((row) => row.entrantId)).toEqual(["a", "z"]);
  });

  it("falls back to the entrant id when two tied teams share a name", () => {
    const table = computeStandings([entrant("b", "Same"), entrant("a", "Same")], []);

    expect(table.map((row) => row.entrantId)).toEqual(["a", "b"]);
  });
});

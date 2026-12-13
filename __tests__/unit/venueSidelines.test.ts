import { describe, expect, it } from "vitest";
import meta from "../../public/stadium/grounds/fair/meta.json";
import beachMeta from "../../public/venues/beach/meta.json";
import arenaMeta from "../../public/venues/deathbowl/meta.json";
import gutterSewerMeta from "../../public/venues/gutter-sewer/meta.json";
import gutterStreetMeta from "../../public/venues/gutter-street/meta.json";
import streetMeta from "../../public/venues/street/meta.json";
import { parseStadiumMeta } from "../../src/boundary/stadium";
import {
  ARENA_SEATS,
  arenaDugouts,
  venueDugouts,
} from "../../src/game/presentation/venueSidelines";
import { PITCH_LAYOUTS } from "../../src/game/variants/pitchLayouts";

describe("venue dugouts", () => {
  it("reproduces the rendered stadium's dugout squares for a 20 × 11 pitch", () => {
    expect(venueDugouts({ cols: 20, rows: 11 })).toEqual(
      parseStadiumMeta(meta).dugouts
    );
  });
});

describe("rendered venues", () => {
  const rendered = [
    ["street", streetMeta],
    ["beach", beachMeta],
    ["gutter-street", gutterStreetMeta],
    ["gutter-sewer", gutterSewerMeta],
  ] as const;

  it.each(rendered)(
    "draws the %s pitch, dugouts and obstacles where the rules put them",
    (venue, raw) => {
      const layout = PITCH_LAYOUTS[venue];
      const art = parseStadiumMeta(raw);
      expect([art.layout, art.cols, art.rows]).toEqual([
        venue,
        layout.cols,
        layout.rows,
      ]);
      expect(art.dugouts).toEqual(venueDugouts(layout));
      expect(raw.obstacles).toEqual(layout.obstacles.map(({ x, y }) => [x, y]));
    }
  );

  it.each([
    ["gutter-street", gutterStreetMeta],
    ["gutter-sewer", gutterSewerMeta],
  ] as const)(
    "draws the %s barricades on the lines the rules use",
    (venue, raw) => {
      expect(raw.barricades).toEqual(
        PITCH_LAYOUTS[venue].barricades.map(({ afterColumn, rows }) => [
          afterColumn,
          rows.min,
          rows.max,
        ])
      );
    }
  );
});

describe("Deathbowl arena", () => {
  it("draws the arena's dugouts where the game puts them, with a tint layer per seat", () => {
    const dugouts = arenaDugouts(PITCH_LAYOUTS.deathbowl);
    expect([arenaMeta.layout, arenaMeta.cols, arenaMeta.rows]).toEqual([
      "deathbowl",
      21,
      21,
    ]);
    expect(arenaMeta.dugouts).toEqual(dugouts);
    expect(Object.keys(arenaMeta.masks)).toEqual([...ARENA_SEATS]);
  });
});

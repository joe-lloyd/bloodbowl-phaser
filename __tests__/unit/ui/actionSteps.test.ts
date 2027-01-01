import { describe, expect, it } from "vitest";
import { NO_DICE, nextView, type DiceView } from "../../../src/ui/components/hud/actionSteps";
import type { Queued } from "../../../src/ui/components/hud/diceTrayController";

const team = { key: "team1", race: "goblin", initial: "G", primary: 1, secondary: 2 };
let seq = 0;

interface Thrown extends Partial<Queued> {
  values: number[];
}

function roll(rollType: string, { values, ...rest }: Thrown): Queued {
  seq += 1;
  return {
    rolls: [{ kind: "d6", values, team }],
    title: rollType,
    result: `${rollType}: ${values.join(", ")}`,
    rollType,
    settled: true,
    seq,
    chain: "turn:troll",
    total: values.reduce((sum, value) => sum + value, 0),
    ...rest,
  };
}

const needs = (rollType: string, value: number, need: number) =>
  roll(rollType, { values: [value], result: `${rollType}: ${String(value)}, needs ${String(need)}+`, state: value >= need ? "success" : "failure" });

function played(items: Queued[]): DiceView {
  let view = NO_DICE;
  for (const item of items) view = nextView(view, item);
  return view;
}

const block = (chosen: Pick<Queued, "chosen">) =>
  roll("Block", { values: [3, 6], block: ["push", "pow"], labels: ["Push", "POW!"], ...chosen });

const told = ({ steps }: DiceView) =>
  steps.map(({ column, title, tries }) => [column, title, tries.map(({ value, mark }) => `${value} ${mark}`).join(", ")].join(" | "));

const loose = (value: number) => {
  const bounce = roll("Bounce Direction", { values: [value] });
  delete bounce.chain;
  return bounce;
};

describe("the steps of one action in the dice box", () => {
  it("lists a whole Doom Diver throw, with both re-rolls in their own step", () => {
    const view = played([
      needs("Really Stupid (Troll)", 1, 2),
      needs("Really Stupid (Troll)", 5, 2),
      roll("Always Hungry", { values: [4] }),
      needs("Throw Team-mate (Troll)", 4, 6),
      roll("Swoop Direction", { values: [3, 5] }),
      needs("Landing (Diver)", 4, 5),
      needs("Landing (Diver)", 6, 5),
    ]);

    expect(told(view)).toEqual([
      "Stupid | Really stupid | 1 missed, 5 made",
      "Hungry | Always hungry | 4 made",
      "Throw | Wobbly | 4 none",
      "Swoop | 5 squares | 5 none",
      "Land | Landing | 4 missed, 6 made",
    ]);
    expect(view.steps.map(({ need }) => need)).toEqual(["2+", "2+", "6+", undefined, "5+"]);
  });

  it("calls a throw on a 1 a miss, not a wobble", () => {
    expect(told(played([needs("Throw Team-mate (Troll)", 1, 6)]))).toEqual(["Throw | Throw | 1 missed"]);
  });

  it("keeps a second Dodge apart from the first when the first was made", () => {
    expect(told(played([needs("Dodge (Grim)", 4, 3), needs("Dodge (Grim)", 5, 3)]))).toHaveLength(2);
  });

  it("starts again with the next player's action", () => {
    const view = played([needs("Dodge (Grim)", 4, 3), { ...needs("Rush (Bork)", 2, 2), chain: "turn:bork" }]);
    expect(told(view)).toEqual(["Rush | Rush | 2 made"]);
  });

  it("never lists rolls that belong to no action", () => {
    expect(played([loose(3), loose(4)]).steps).toHaveLength(1);
  });

  it("shows the need before the die lands and no value until it has", () => {
    const view = played([{ ...needs("Pass (Nell)", 4, 3), settled: false }]);
    expect(view.steps[0]).toMatchObject({ title: "Pass", need: "3+", tries: [{ value: "", mark: "none" }] });
  });

  it("replaces a roll in the air with the same roll landed", () => {
    const landed = needs("Pass (Nell)", 4, 3);
    expect(told(played([{ ...landed, settled: false }, landed]))).toEqual(["Pass | Pass | 4 made"]);
  });

  it("names the block die that was picked, and a re-roll before the pick", () => {
    expect(told(played([block({}), block({ chosen: 1 })]))).toEqual(["Block | POW! |  none, Pow none"]);
    expect(told(played([block({ chosen: 0 }), block({ chosen: 1 })]))).toHaveLength(2);
  });

  it("still marks a re-roll that a Loner roll comes before", () => {
    const view = played([needs("Bone Head (Ogre)", 1, 2), needs("Loner (Ogre)", 5, 4), needs("Bone Head (Ogre)", 4, 2)]);
    expect(told(view)).toEqual(["Loner | Loner | 5 made", "Bone | Bone head | 1 missed, 4 made"]);
  });

  it("does not call the same block dice a re-roll when Loner fails", () => {
    expect(told(played([block({}), needs("Loner (Ogre)", 2, 4), block({ chosen: 1 })]))).toEqual([
      "Loner | Loner | 2 missed",
      "Block | POW! | Pow none",
    ]);
  });

  it("takes the armour's own verdict and number", () => {
    const view = played([
      roll("Armour Roll (Grim)", { values: [5, 4], need: "9+", verdict: { title: "Broken", value: "10", mark: "missed" } }),
      roll("Injury Roll (Grim)", { values: [2, 2], verdict: { title: "Stunned", mark: "missed" } }),
    ]);
    expect(told(view)).toEqual(["Armour | Broken | 10 missed", "Injury | Stunned | 4 missed"]);
    expect(view.steps[0]?.need).toBe("9+");
  });

  it("keeps the last roll to fade out with once the dice are gone", () => {
    const view = nextView(played([needs("Pass (Nell)", 4, 3)]), null);
    expect(view.open).toBe(false);
    expect(view.steps).toHaveLength(1);
  });
});

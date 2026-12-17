import { expect, it } from "vitest";
import { modelArt } from "../../src/game/presentation/playerArt";
import { BARGE_CONTACT_MS, BARGE_MS, STAGGER_MS, bargeFrame, staggerFrame } from "../../src/game/presentation/pushMotion";

const art = modelArt("black_orc");
const posed = { art, facing: "e", posed: true } as const;
const classic = { art, facing: "e", posed: false } as const;

it("plays the barge and stagger poses on a body that has them, and its own block and fall frames on one that does not", () => {
  expect([0, BARGE_CONTACT_MS, BARGE_MS].map((at) => bargeFrame(posed, at))).toEqual(["barge/e/0", "barge/e/4", "barge/e/5"]);
  expect([0, STAGGER_MS / 2, STAGGER_MS].map((at) => staggerFrame(posed, at))).toEqual([
    "stagger/e/0",
    "stagger/e/2",
    "stagger/e/5",
  ]);

  expect([0, BARGE_CONTACT_MS, BARGE_MS].map((at) => bargeFrame(classic, at))).toEqual(["block/e/0", "block/e/8", "block/e/15"]);
  expect([0, STAGGER_MS / 2, STAGGER_MS].map((at) => staggerFrame(classic, at))).toEqual(["fall/e/0", "fall/e/3", "fall/e/0"]);
});

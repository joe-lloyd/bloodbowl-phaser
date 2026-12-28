import { expect, it } from "vitest";
import { ballGrip } from "../../../src/game/elements/ballGrip";

const OWN = ["bomber", "necrotect", "scorpion", "skeleton", "stalker"].map((name) => `lybaras_${name}`);

it("gives a ball hand to everyone except the Necrotect, who has No Ball", () => {
  const carriers = OWN.filter((model) => ballGrip(model, "run/e/0"));
  expect(carriers).toEqual(OWN.filter((model) => model !== "lybaras_necrotect"));
});


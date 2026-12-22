import { expect, it } from "vitest";
import { ballGrip } from "../../../src/game/elements/ballGrip";
import { fixtureValue } from "../../../src/testing/fixtureValue";

const heights = (clip: string, count: number, body: string) =>
  Array.from({ length: count }, (_, i) => fixtureValue(ballGrip("pogoer", `${clip}/se/${String(i)}`, body)).y);

it.each(["m", "f"])("carries the ball on the pogo stick's bar while the %s Pogoer hops", (body) => {
  for (const clip of [heights("idle", 78, body), heights("run", 20, body)]) {
    expect(Math.max(...clip)).toBeLessThan(-12);
    expect(Math.max(...clip) - Math.min(...clip)).toBeGreaterThan(5);
  }
});

it("throws from the raised hand, not from the bar", () => {
  const bar = fixtureValue(ballGrip("pogoer", "pass/se/0", "m"));
  const release = fixtureValue(ballGrip("pogoer", "pass/se/8", "m"));
  expect(release.y).toBeLessThan(bar.y - 3);
});

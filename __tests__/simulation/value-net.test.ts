import { describe, expect, it } from "vitest";
import { valueOfEncoded } from "../../src/simulation/ai/valueNet";
import probe from "../fixtures/valueNetProbe.json";

describe("value network forward pass", () => {
  it("matches the trained network on held-out boards", () => {
    const got = probe.x.map((bytes, i) =>
      valueOfEncoded({
        bytes: Uint8Array.from(bytes),
        features: probe.f[i] ?? [],
        base: probe.base[i] ?? 0,
      })
    );
    for (const [i, value] of got.entries())
      expect(value).toBeCloseTo(probe.expect[i] ?? Number.NaN, 4);
  });
});

import { describe, expect, it } from "vitest";
import type { PadReading } from "../../../src/boundary/gamepad";
import { PadDecoder, type PadSignal } from "../../../src/ui/pad/padInput";

const STILL = { x: 0, y: 0 };

const reading = (change: Partial<PadReading> & { down?: number[] } = {}): PadReading => {
  const { down = [], ...rest } = change;
  return {
    slot: 0,
    id: "pad",
    pressed: Array.from({ length: 17 }, (_, index) => down.includes(index)),
    left: STILL,
    right: STILL,
    triggers: STILL,
    ...rest,
  };
};

const FRAME_MS = 16;

function play(moments: readonly { until: number; pad: PadReading }[]): PadSignal[] {
  const decoder = new PadDecoder();
  const seen: PadSignal[] = [];
  let now = 0;
  for (const { until, pad } of moments)
    for (; now < until; now += FRAME_MS) seen.push(...decoder.read(pad, now).signals);
  return seen;
}

const steps = (signals: PadSignal[]) =>
  signals.flatMap((signal) => (signal.kind === "step" ? [signal.heading] : []));

const UP = 12;
const RIGHT = 15;

describe("reading a controller", () => {
  it.each([
    { push: "right", left: { x: 1, y: 0 }, heading: { x: 1, y: 0 } },
    { push: "a little off right", left: { x: 0.9, y: 0.3 }, heading: { x: 1, y: 0 } },
    { push: "down and right", left: { x: 0.7, y: 0.7 }, heading: { x: 1, y: 1 } },
    { push: "up and left", left: { x: -0.6, y: -0.7 }, heading: { x: -1, y: -1 } },
    { push: "up", left: { x: 0.1, y: -1 }, heading: { x: 0, y: -1 } },
  ])("moves one square $push for a short push", ({ left, heading }) => {
    expect(steps(play([{ until: 200, pad: reading({ left }) }]))).toEqual([heading]);
  });

  it("ignores a stick that rests off centre", () => {
    expect(play([{ until: 1000, pad: reading({ left: { x: 0.3, y: 0.2 } }) }])).toEqual([]);
  });

  it("repeats while the stick is held", () => {
    expect(steps(play([{ until: 700, pad: reading({ left: { x: 1, y: 0 } }) }]))).toHaveLength(5);
  });

  it("moves for a tap shorter than the settling time", () => {
    const signals = play([
      { until: 20, pad: reading({ down: [RIGHT] }) },
      { until: 200, pad: reading() },
    ]);
    expect(signals).toEqual([{ kind: "step", by: "dpad", heading: { x: 1, y: 0 } }]);
  });

  it("reads two pad buttons pressed a moment apart as one diagonal", () => {
    const signals = play([
      { until: 20, pad: reading({ down: [UP] }) },
      { until: 200, pad: reading({ down: [UP, RIGHT] }) },
      { until: 220, pad: reading({ down: [RIGHT] }) },
      { until: 400, pad: reading() },
    ]);
    expect(steps(signals)).toEqual([{ x: 1, y: -1 }]);
  });

  it("presses a button once however long it is down", () => {
    const signals = play([
      { until: 900, pad: reading({ down: [0] }) },
      { until: 1000, pad: reading() },
      { until: 1100, pad: reading({ down: [0, 5] }) },
    ]);
    expect(signals).toEqual([
      { kind: "press", button: "a" },
      { kind: "press", button: "a" },
      { kind: "press", button: "rb" },
    ]);
  });

  it.each([
    { hold: "a tap", ms: 500, signals: [{ kind: "press", button: "x" }] },
    { hold: "a long hold", ms: 2000, signals: [{ kind: "press", button: "x" }, { kind: "held" }] },
  ])("ends the turn only after a long hold: $hold", ({ ms, signals }) => {
    expect(play([{ until: ms, pad: reading({ down: [2] }) }])).toEqual(signals);
  });

  it("zooms with the difference between the triggers and pans with the right stick", () => {
    const { zoom, look } = new PadDecoder().read(
      reading({ triggers: { x: 0.25, y: 1 }, right: { x: 0, y: -1 } }),
      0
    );
    expect({ zoom, look }).toEqual({ zoom: 0.75, look: { x: 0, y: -1 } });
  });
});

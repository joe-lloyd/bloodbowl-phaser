import { describe, it, expect } from "vitest";
import {
  computeResume,
  nextTurnDeadline,
  type TimerState,
} from "../../src/firebase/lobby";

const base = (over: Partial<TimerState>): TimerState => ({
  deadline: 100_000,
  pausedBy: "alice",
  pausedAt: 10_000,
  banks: { alice: 5 * 60_000, bob: 5 * 60_000 },
  ...over,
});

describe("turn clock resume", () => {
  it("deducts the paused duration from the pauser's bank and pushes the deadline out by it", () => {
    const { remainingBankMs, newDeadline } = computeResume(base({}), "alice", 40_000);
    expect(remainingBankMs).toBe(5 * 60_000 - 30_000);
    expect(newDeadline).toBe(100_000 + 30_000);
  });

  it("clamps the bank at zero when the pause outlasts it (exhaustion)", () => {
    const timer = base({ banks: { alice: 5000, bob: 300_000 } });

    const { remainingBankMs } = computeResume(timer, "alice", 40_000);
    expect(remainingBankMs).toBe(0);
  });
});

describe("no time limit (turnSeconds sentinel)", () => {
  it("returns an expiring deadline for a normal turnSeconds value", () => {
    expect(nextTurnDeadline(120, 1000)).toBe(1000 + 120_000);
  });

  it.each([0, -5])(
    "returns null when turnSeconds is %i (no time limit)",
    (turnSeconds) => {
      expect(nextTurnDeadline(turnSeconds, 1000)).toBeNull();
    }
  );
});

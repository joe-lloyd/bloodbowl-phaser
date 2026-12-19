import { afterEach, describe, expect, it, vi } from "vitest";
import { diceTakeOff, watchDiceFlight } from "../../src/game/presentation/diceFlight";
import { DIE_LANDING_TIMEOUT_MS } from "../../src/game/presentation/diceWatch";

describe("dice in the air", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("is up from the first throw until the last one lands, and a throw that never lands comes down after the landing timeout", () => {
    vi.useFakeTimers();
    const seen: boolean[] = [];
    const stop = watchDiceFlight((flying) => {
      seen.push(flying);
    });

    const first = diceTakeOff();
    const second = diceTakeOff();
    first();
    first();
    second();
    diceTakeOff();
    vi.advanceTimersByTime(DIE_LANDING_TIMEOUT_MS);
    stop();

    expect(seen).toEqual([true, false, true, false]);
  });
});

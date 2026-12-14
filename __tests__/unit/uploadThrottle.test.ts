import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { uploadThrottle } from "../../src/firebase/uploadThrottle";

function recordedThrottle() {
  const sent: number[] = [];
  const throttle = uploadThrottle<number>((value) => {
    sent.push(value);
  }, 1000);
  return { sent, throttle };
}

function withOneSentAndOneWaiting() {
  const recorded = recordedThrottle();
  recorded.throttle.push(1);
  vi.advanceTimersByTime(0);
  recorded.throttle.push(2);
  return recorded;
}

describe("upload throttle", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("sends the first value at once and only the newest of a burst later", () => {
    const { sent, throttle } = withOneSentAndOneWaiting();
    expect(sent).toEqual([1]);
    throttle.push(3);
    vi.advanceTimersByTime(999);
    expect(sent).toEqual([1]);
    vi.advanceTimersByTime(1);
    expect(sent).toEqual([1, 3]);
  });

  it("sends at once again after a quiet interval", () => {
    const { sent, throttle } = recordedThrottle();
    throttle.push(1);
    vi.advanceTimersByTime(1500);
    throttle.push(2);
    vi.advanceTimersByTime(0);
    expect(sent).toEqual([1, 2]);
  });

  it("flushes a waiting value straight away, once", () => {
    const { sent, throttle } = withOneSentAndOneWaiting();
    throttle.flush();
    expect(sent).toEqual([1, 2]);
    vi.advanceTimersByTime(5000);
    throttle.flush();
    expect(sent).toEqual([1, 2]);
  });

  it("drops a waiting value when cancelled", () => {
    const { sent, throttle } = withOneSentAndOneWaiting();
    throttle.cancel();
    vi.advanceTimersByTime(5000);
    expect(sent).toEqual([1]);
  });
});

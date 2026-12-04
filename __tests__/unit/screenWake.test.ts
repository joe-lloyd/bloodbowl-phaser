import { afterEach, describe, expect, it, vi } from "vitest";
import { keepScreenAwake } from "../../src/boundary/screenWake";

class FakeSentinel {
  released = false;
  release(): Promise<void> {
    this.released = true;
    return Promise.resolve();
  }
}

function settle(): Promise<unknown> {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

function fakePhone(refusals = 0) {
  const page = Object.assign(new EventTarget(), {
    visibilityState: "visible",
  });
  const sentinels: FakeSentinel[] = [];
  let refusalsLeft = refusals;
  const request = vi.fn((type: string) => {
    if (type !== "screen") return Promise.reject(new Error(type));
    if (refusalsLeft > 0) {
      refusalsLeft -= 1;
      return Promise.reject(new Error("low power"));
    }
    const sentinel = new FakeSentinel();
    sentinels.push(sentinel);
    return Promise.resolve(sentinel);
  });
  vi.stubGlobal("document", page);
  vi.stubGlobal("navigator", { wakeLock: { request } });
  const show = (state: "visible" | "hidden") => {
    page.visibilityState = state;
    page.dispatchEvent(new Event("visibilitychange"));
    return settle();
  };
  const tap = () => {
    page.dispatchEvent(new Event("pointerdown"));
    return settle();
  };
  return { request, sentinels, settle, show, tap };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("keepScreenAwake", () => {
  it("keeps the screen on once the match starts", async () => {
    const phone = fakePhone();
    keepScreenAwake();
    await phone.settle();
    expect(phone.request).toHaveBeenCalledWith("screen");
    expect(phone.sentinels.map((s) => s.released)).toEqual([false]);
  });

  it("takes the lock again after the player switches apps and comes back", async () => {
    const phone = fakePhone();
    keepScreenAwake();
    await phone.settle();
    await phone.sentinels[0]?.release();
    await phone.show("hidden");
    expect(phone.request).toHaveBeenCalledTimes(1);
    await phone.show("visible");
    expect(phone.sentinels.map((s) => s.released)).toEqual([true, false]);
  });

  it("does not ask twice while the lock is held", async () => {
    const phone = fakePhone();
    keepScreenAwake();
    await phone.settle();
    await phone.tap();
    await phone.show("visible");
    expect(phone.request).toHaveBeenCalledTimes(1);
  });

  it("tries again on the next tap when the phone refuses", async () => {
    const phone = fakePhone(1);
    keepScreenAwake();
    await phone.settle();
    expect(phone.sentinels).toEqual([]);
    await phone.tap();
    expect(phone.sentinels.map((s) => s.released)).toEqual([false]);
  });

  it("lets the screen sleep again when the match ends", async () => {
    const phone = fakePhone();
    const wake = keepScreenAwake();
    await phone.settle();
    wake.dispose();
    await phone.show("hidden");
    await phone.show("visible");
    await phone.tap();
    expect(phone.request).toHaveBeenCalledTimes(1);
    expect(phone.sentinels.map((s) => s.released)).toEqual([true]);
  });

  it("releases a lock that arrives after the match ended", async () => {
    const phone = fakePhone();
    const wake = keepScreenAwake();
    wake.dispose();
    await phone.settle();
    expect(phone.sentinels.map((s) => s.released)).toEqual([true]);
  });

  it("does nothing on a browser without wake lock", () => {
    vi.stubGlobal("document", new EventTarget());
    vi.stubGlobal("navigator", {});
    expect(() => {
      keepScreenAwake().dispose();
    }).not.toThrow();
  });
});

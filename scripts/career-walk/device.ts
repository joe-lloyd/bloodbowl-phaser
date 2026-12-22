import { cacheSaves, openBook, snapshot } from "../../src/boundary/careerBook";
import type { Career } from "../../src/boundary/career";

const keys = {
  getItem(this: Record<string, unknown>, key: string) {
    const value = Object.hasOwn(this, key) ? this[key] : null;
    return typeof value === "string" ? value : null;
  },
  setItem(this: Record<string, unknown>, key: string, value: string) { this[key] = value; },
  removeItem(this: Record<string, unknown>, key: string) { Reflect.deleteProperty(this, key); },
};

export function plugInDevice() {
  const storage: unknown = Object.create(keys);
  Object.defineProperty(globalThis, "localStorage", { value: storage, configurable: true });
}

export function saveAndReload(run: Career): Career {
  if (!cacheSaves(null, [snapshot(run)], "local")) throw new Error("the save was not written");
  const { active } = openBook(null);
  if (!active) throw new Error("the save cannot be read back");
  return active;
}

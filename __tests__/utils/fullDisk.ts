import { vi } from "vitest";

export function fullDisk(): void {
  const disk = localStorage;
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => disk.getItem(key),
    setItem: () => {
      throw new DOMException("quota exceeded", "QuotaExceededError");
    },
    removeItem: (key: string) => {
      disk.removeItem(key);
    },
    clear: () => {
      disk.clear();
    },
  });
}

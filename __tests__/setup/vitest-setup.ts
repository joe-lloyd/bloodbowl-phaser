import { vi, beforeAll, afterEach } from "vitest";

beforeAll(() => {
  vi.stubGlobal("ResizeObserver", vi.fn<(...args: []) => object>().mockImplementation(() => ({
    observe: vi.fn<(...args: unknown[]) => undefined>(),
    unobserve: vi.fn<(...args: unknown[]) => undefined>(),
    disconnect: vi.fn<(...args: unknown[]) => undefined>(),
  })));
});

afterEach(() => {
  vi.clearAllMocks();
});

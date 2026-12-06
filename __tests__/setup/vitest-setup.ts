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

vi.mock("phaser", () => {
  return {
    default: {
      Math: {
        Easing: {
          Cubic: {
            InOut: vi.fn<(...args: unknown[]) => undefined>(),
          },
          Sine: {
            easeInOut: vi.fn<(...args: unknown[]) => undefined>(),
          },
        },
      },
      Events: {
        EventEmitter: class {
          on = vi.fn<(...args: unknown[]) => undefined>();
          off = vi.fn<(...args: unknown[]) => undefined>();
          emit = vi.fn<(...args: unknown[]) => undefined>();
          once = vi.fn<(...args: unknown[]) => undefined>();
        },
      },
      Geom: {
        Rectangle: class {
          static Contains = vi.fn<(...args: unknown[]) => undefined>();
          public x: number;
          public y: number;
          public width: number;
          public height: number;
          constructor(x: number, y: number, width: number, height: number) {
            this.x = x;
            this.y = y;
            this.width = width;
            this.height = height;
          }
        },
      },
      GameObjects: {
        Container: class {},
        Sprite: class {},
        Image: class {},
        Graphics: class {},
        Text: class {},
      },
      Scene: class {},
    },
  };
});

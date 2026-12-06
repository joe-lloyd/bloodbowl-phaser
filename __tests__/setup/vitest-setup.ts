import { vi, beforeAll, afterEach } from "vitest";

beforeAll(() => {
  vi.stubGlobal("ResizeObserver", vi.fn<[], object>().mockImplementation(() => ({
    observe: vi.fn<unknown[], undefined>(),
    unobserve: vi.fn<unknown[], undefined>(),
    disconnect: vi.fn<unknown[], undefined>(),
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
            InOut: vi.fn<unknown[], undefined>(),
          },
          Sine: {
            easeInOut: vi.fn<unknown[], undefined>(),
          },
        },
      },
      Events: {
        EventEmitter: class {
          on = vi.fn<unknown[], undefined>();
          off = vi.fn<unknown[], undefined>();
          emit = vi.fn<unknown[], undefined>();
          once = vi.fn<unknown[], undefined>();
        },
      },
      Geom: {
        Rectangle: class {
          static Contains = vi.fn<unknown[], undefined>();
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

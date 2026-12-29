import type { PadReading, Stick } from "../../boundary/gamepad";
import type { PadHeading } from "../../types/gameEvents/pad";

const BUTTONS = {
  a: 0, b: 1, x: 2, y: 3, lb: 4, rb: 5, view: 8, menu: 9, r3: 11,
} as const;

export type PadButton = keyof typeof BUTTONS;

const BUTTON_NAMES = Object.keys(BUTTONS).filter(
  (name): name is PadButton => name in BUTTONS
);

const DPAD = { up: 12, down: 13, left: 14, right: 15 } as const;

export type PadSignal =
  | { kind: "press"; button: PadButton }
  | { kind: "held" }
  | { kind: "step"; by: "stick" | "dpad"; heading: PadHeading };

export interface PadFrame {
  readonly signals: readonly PadSignal[];
  readonly look: Stick;
  readonly zoom: number;
  readonly holding: boolean;
  readonly busy: boolean;
}

export const HOLD_MS = 650;
const SETTLE_MS = 45;
const FIRST_REPEAT_MS = 300;
const REPEAT_MS = 110;
const STEP_ZONE = 0.5;
const LOOK_ZONE = 0.18;
const STILL: PadHeading = { x: 0, y: 0 };

const isStill = ({ x, y }: PadHeading) => x === 0 && y === 0;

const sign = (value: number): -1 | 0 | 1 => {
  if (Math.abs(value) < 0.5) return 0;
  return value > 0 ? 1 : -1;
};

function stickHeading({ x, y }: Stick): PadHeading {
  if (Math.hypot(x, y) < STEP_ZONE) return STILL;
  const eighth = (Math.round((Math.atan2(y, x) * 4) / Math.PI) * Math.PI) / 4;
  return { x: sign(Math.cos(eighth)), y: sign(Math.sin(eighth)) };
}

function dpadHeading(pressed: readonly boolean[]): PadHeading {
  const down = (index: number) => (pressed[index] ? 1 : 0);
  return {
    x: sign(down(DPAD.right) - down(DPAD.left)),
    y: sign(down(DPAD.down) - down(DPAD.up)),
  };
}

function lookFrom(stick: Stick): Stick {
  const push = Math.min(1, Math.hypot(stick.x, stick.y));
  if (push < LOOK_ZONE) return STILL;
  const speed = ((push - LOOK_ZONE) / (1 - LOOK_ZONE)) ** 2 / push;
  return { x: stick.x * speed, y: stick.y * speed };
}

class Repeater {
  private heading = STILL;
  private stepped = false;
  private nextAt = 0;
  private wait = FIRST_REPEAT_MS;

  read(heading: PadHeading, now: number): PadHeading | null {
    if (isStill(heading)) return this.letGo();
    if (heading.x !== this.heading.x || heading.y !== this.heading.y) {
      this.heading = heading;
      this.nextAt = now + SETTLE_MS;
      this.wait = FIRST_REPEAT_MS;
    }
    if (now < this.nextAt) return null;
    this.nextAt = now + this.wait;
    this.wait = REPEAT_MS;
    this.stepped = true;
    return heading;
  }

  private letGo(): PadHeading | null {
    const tapped = isStill(this.heading) || this.stepped ? null : this.heading;
    this.heading = STILL;
    this.stepped = false;
    return tapped;
  }
}

export class PadDecoder {
  private down = new Set<PadButton>();
  private holdSince: number | null = null;
  private readonly stick = new Repeater();
  private readonly dpad = new Repeater();

  read(reading: PadReading, now: number): PadFrame {
    const signals = [
      ...this.presses(reading.pressed),
      ...this.hold(now),
      ...this.steps(reading, now),
    ];
    const look = lookFrom(reading.right);
    const zoom = reading.triggers.y - reading.triggers.x;
    return {
      signals,
      look,
      zoom: Math.abs(zoom) < LOOK_ZONE ? 0 : zoom,
      holding: Number.isFinite(this.holdSince),
      busy: signals.length > 0 || look.x !== 0 || look.y !== 0 || Math.abs(zoom) >= LOOK_ZONE,
    };
  }

  private presses(pressed: readonly boolean[]): PadSignal[] {
    const now = new Set(BUTTON_NAMES.filter((name) => pressed[BUTTONS[name]]));
    const fresh = [...now].filter((name) => !this.down.has(name));
    this.down = now;
    return fresh.map((button) => ({ kind: "press", button }));
  }

  private hold(now: number): PadSignal[] {
    if (!this.down.has("x")) {
      this.holdSince = null;
      return [];
    }
    this.holdSince ??= now;
    if (now - this.holdSince < HOLD_MS) return [];
    this.holdSince = Infinity;
    return [{ kind: "held" }];
  }

  private steps({ left, pressed }: PadReading, now: number): PadSignal[] {
    const stick = this.stick.read(stickHeading(left), now);
    const dpad = this.dpad.read(dpadHeading(pressed), now);
    return [
      ...(stick ? [{ kind: "step", by: "stick", heading: stick } as const] : []),
      ...(dpad ? [{ kind: "step", by: "dpad", heading: dpad } as const] : []),
    ];
  }
}

import { type PadReading, readPads } from "../../boundary/gamepad";
import { backWithinApp } from "../../boundary/pageHistory";
import type { PadHeading } from "../../types/gameEvents/pad";
import {
  activate, adjust, afterInOrder, firstChoice, firstOnPage, goBack, isEnabled, isShown, neighbour, showFocus,
} from "./controls";
import { cardinal } from "./nearest";
import { type PadButton, PadDecoder, type PadFrame, type PadSignal } from "./padInput";
import {
  MENU_BUTTON, openPlace, type Place, scrollerOf, wholeScreen,
} from "./places";
import "./pad.css";

const LOOK_AGAIN_MS = 100;
const SURPRISE_MS = 250;
const LOOK_PX_PER_MS = 1.1;
const PUT_DOWN = ["pointermove", "pointerdown", "keydown"] as const;

const findShown = (selector: string): HTMLElement | undefined =>
  [...document.querySelectorAll<HTMLElement>(selector)].find(
    (element) => isShown(element) && isEnabled(element)
  );

export class PadPilot {
  private readonly decoders = new Map<number, PadDecoder>();
  private frame = 0;
  private lastTick = 0;
  private awake = false;

  private place: Place | null = null;
  private focused: HTMLElement | null = null;
  private seenAt = 0;
  private openTo = 0;

  start(): void {
    if (this.frame !== 0) return;
    this.lastTick = performance.now();
    this.frame = requestAnimationFrame(this.tick);
  }

  stop(): void {
    cancelAnimationFrame(this.frame);
    this.frame = 0;
    this.sleep();
  }

  private readonly tick = (now: number): void => {
    const readings = readPads();
    if (readings.length === 0) {
      this.stop();
      return;
    }
    const elapsed = Math.min(50, now - this.lastTick);
    this.lastTick = now;
    const frames = readings.map((reading) => this.read(reading, now));
    if (this.awake) for (const frame of frames) this.sweep(frame, elapsed);
    this.frame = requestAnimationFrame(this.tick);
  };

  private read(reading: PadReading, now: number): PadFrame {
    const decoder = this.decoders.get(reading.slot) ?? new PadDecoder();
    this.decoders.set(reading.slot, decoder);
    const frame = decoder.read(reading, now);
    if (!this.awake) {
      if (frame.busy) this.wake(now);
      return frame;
    }
    if (frame.busy || now - this.seenAt > LOOK_AGAIN_MS) this.settle(now);
    for (const signal of frame.signals) {
      this.handle(signal, now);
      this.settle(now);
    }
    return frame;
  }

  private wake(now: number): void {
    this.awake = true;
    document.documentElement.dataset["input"] = "pad";
    for (const event of PUT_DOWN)
      addEventListener(event, this.onOtherInput, { capture: true });
    this.settle(now);
  }

  private sleep(): void {
    if (!this.awake) return;
    this.awake = false;
    this.place = null;
    this.focus(null);
    delete document.documentElement.dataset["input"];
    for (const event of PUT_DOWN)
      removeEventListener(event, this.onOtherInput, { capture: true });
  }

  private readonly onOtherInput = (event: Event): void => {
    if (!event.isTrusted) return;
    const still =
      event instanceof PointerEvent &&
      event.type === "pointermove" &&
      event.movementX === 0 &&
      event.movementY === 0;
    if (!still) this.sleep();
  };

  private settle(now: number): void {
    this.seenAt = now;
    this.place = openPlace() ?? wholeScreen();
    const { place, focused } = this;
    if (place && !(focused && place.controls.includes(focused)))
      this.refocus(place, now);
  }

  private refocus(place: Place, now: number): void {
    this.focus(
      place.kind === "screen" ? firstOnPage(place.controls) : firstChoice(place.controls)
    );
    if (this.focused) this.openTo = now + SURPRISE_MS;
  }

  private focus(control: HTMLElement | null): void {
    this.focused = control;
    showFocus(control);
  }

  private handle(signal: PadSignal, now: number): void {
    if (signal.kind === "step") this.step(signal.heading);
    else if (now >= this.openTo || !this.answers(signal.button))
      this.presses[signal.button]();
  }

  private answers(button: PadButton): boolean {
    return button === "a" || button === "b";
  }

  private readonly presses: Record<PadButton, () => void> = {
    a: () => { if (this.focused) activate(this.focused); },
    b: () => { this.back(); },
    x: () => undefined,
    y: () => undefined,
    lb: () => { this.turn(-1); },
    rb: () => { this.turn(1); },
    view: () => undefined,
    menu: () => { findShown(MENU_BUTTON)?.click(); },
    r3: () => undefined,
  };

  private back(): void {
    const { place, focused } = this;
    if (place?.kind === "screen") backWithinApp();
    else if (place) goBack(place.root, focused);
  }

  private turn(by: 1 | -1): void {
    if (this.place) this.focus(afterInOrder(this.focused, this.place.controls, by));
  }

  private step(heading: PadHeading): void {
    const { place, focused } = this;
    if (!place || !focused) return;
    const way = cardinal(heading);
    if (way.x !== 0 && adjust(focused, way.x)) return;
    const next = neighbour(focused, place.controls, way);
    if (next) this.focus(next);
  }

  private sweep({ look }: PadFrame, elapsed: number): void {
    const { place, focused } = this;
    const px = LOOK_PX_PER_MS * elapsed;
    if (place) scrollerOf(focused ?? place.root)?.scrollBy(look.x * px, look.y * px);
  }
}

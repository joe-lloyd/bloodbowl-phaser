import { type PadReading, readPads, type Stick } from "../../boundary/gamepad";
import { backWithinApp } from "../../boundary/pageHistory";
import type { PadBoardCommand, PadHeading } from "../../types/gameEvents/pad";
import { GameEventNames } from "../../types/events";
import { appSound } from "../sound/SoundManager";
import { linkedBoard } from "./boardLink";
import {
  activate, adjust, afterInOrder, firstChoice, goBack, isEnabled, isShown, neighbour, showFocus,
} from "./controls";
import { cardinal } from "./nearest";
import { type PadButton, PadDecoder, type PadFrame, type PadSignal } from "./padInput";
import { familyOf, type PadFamily, showPad } from "./padStore";
import {
  commandPlace, HOLD_BUTTON, MENU_BUTTON, openPlace, type Place, scrollerOf, wholeScreen,
} from "./places";
import {
  activeInView, firstInView, firstOnPage, isInView, nearestInView, showsMain,
} from "./view";
import "./pad.css";

const LOOK_AGAIN_MS = 100;
const SURPRISE_MS = 250;
const LOOK_PX_PER_MS = 1.1;
const ZOOM_PER_MS = 0.0014;
const PUT_DOWN = ["pointermove", "pointerdown", "keydown", "wheel"] as const;

const USES_HIGHLIGHT = new Set<PadButton>(["a", "lb", "rb"]);

const ownScreen = ({ root }: Place) => root.matches("[data-pad-region]");

const findShown = (selector: string): HTMLElement | undefined =>
  [...document.querySelectorAll<HTMLElement>(selector)].find(
    (element) => isShown(element) && isEnabled(element)
  );

export class PadPilot {
  private readonly decoders = new Map<number, PadDecoder>();
  private frame = 0;
  private lastTick = 0;
  private family: PadFamily = "xbox";
  private awake = false;

  private place: Place | null = null;
  private focused: HTMLElement | null = null;
  private wasInView = false;
  private stayedAt: { url: string; x: number; y: number } | null = null;
  private pageIsLoading = false;
  private seenAt = 0;
  private openTo = 0;

  private choosing = false;
  private peeking = false;
  private roaming = false;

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
    document.documentElement.toggleAttribute(
      "data-pad-holding",
      this.awake && frames.some((frame) => frame.holding)
    );
    this.frame = requestAnimationFrame(this.tick);
  };

  private read(reading: PadReading, now: number): PadFrame {
    const decoder = this.decoders.get(reading.slot) ?? new PadDecoder();
    this.decoders.set(reading.slot, decoder);
    const frame = decoder.read(reading, now);
    if (!this.awake) {
      if (frame.busy) this.wake(reading.id, now);
      return frame;
    }
    if (frame.busy || now - this.seenAt > LOOK_AGAIN_MS) this.settle(now);
    for (const signal of frame.signals) {
      this.handle(signal, now);
      this.settle(now);
    }
    if (frame.busy) this.family = familyOf(reading.id);
    return frame;
  }

  private wake(id: string, now: number): void {
    this.awake = true;
    this.family = familyOf(id);
    document.documentElement.dataset["input"] = "pad";
    appSound.unlock();
    for (const event of PUT_DOWN)
      addEventListener(event, this.onOtherInput, { capture: true });
    this.settle(now);
  }

  private sleep(): void {
    if (!this.awake) return;
    this.awake = false;
    this.choosing = false;
    this.peeking = false;
    this.roaming = false;
    this.place = null;
    this.focus(null);
    delete document.documentElement.dataset["input"];
    delete document.documentElement.dataset["padHolding"];
    for (const event of PUT_DOWN)
      removeEventListener(event, this.onOtherInput, { capture: true });
    this.send({ kind: "sleep" });
    this.publish();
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

  private send(command: PadBoardCommand): void {
    linkedBoard()?.emit(GameEventNames.UI_Pad, command);
  }

  private publish(): void {
    const kind = this.place?.kind;
    const outside = kind === "commands" ? "commands" : "menu";
    showPad({
      awake: this.awake,
      family: this.family,
      place: kind ? outside : "pitch",
      commands: commandPlace() !== null,
    });
  }

  private locate(): Place | null {
    const open = openPlace();
    if (open && !(this.peeking && open.kind === "dialog")) return open;
    if (!open) this.peeking = false;
    if (this.roaming || !linkedBoard()) return wholeScreen();
    return this.choosing ? commandPlace() : null;
  }

  private settle(now: number): void {
    this.seenAt = now;
    this.place = this.locate();
    const { place, focused } = this;
    if (!place) {
      this.choosing = false;
      this.focus(null);
    } else if (!focused || !place.controls.includes(focused) || this.isMisplaced(place, focused, now)) {
      this.refocus(place, now);
    } else if (place.kind === "screen" && !this.pageIsLoading) this.remember(focused);
    this.publish();
  }

  private isMisplaced(place: Place, focused: HTMLElement, now: number): boolean {
    return (
      this.isSpent(place, focused) ||
      this.hasSlipped(now) ||
      (this.pageIsLoading && showsMain(place.controls))
    );
  }

  private remember(focused: HTMLElement): void {
    const { left, top, width, height } = focused.getBoundingClientRect();
    this.stayedAt = { url: location.href, x: left + width / 2, y: top + height / 2 };
  }

  private landing({ kind, controls }: Place): HTMLElement | null {
    if (kind !== "screen") return firstChoice(controls);
    if (this.pageIsLoading && showsMain(controls)) return firstInView(controls);
    const { stayedAt } = this;
    const near =
      stayedAt?.url === location.href
        ? (activeInView(controls) ?? nearestInView(stayedAt, controls))
        : null;
    return near ?? firstOnPage(controls);
  }

  private isSpent(place: Place, control: HTMLElement): boolean {
    return place.kind === "commands" && !isEnabled(control);
  }

  private isLost(): boolean {
    const { place, focused, wasInView } = this;
    return place?.kind !== "commands" && wasInView && focused !== null && !isInView(focused);
  }

  private hasSlipped(now: number): boolean {
    return now < this.openTo && this.isLost();
  }

  private findAgain(): boolean {
    const near = this.isLost() ? firstInView(this.place?.controls ?? []) : null;
    if (near) this.focus(near);
    return near !== null;
  }

  private refocus(place: Place, now: number): void {
    if (place.kind === "commands") {
      this.choosing = false;
      this.place = null;
      this.focus(null);
      return;
    }
    const landing = this.landing(place);
    this.focus(landing);
    if (!landing) return;
    this.openTo = now + SURPRISE_MS;
    this.pageIsLoading =
      place.kind === "screen" && document.querySelector("[data-pad-main]") !== null && !showsMain(place.controls);
  }

  private focus(control: HTMLElement | null): void {
    this.focused = control;
    this.pageIsLoading = false;
    showFocus(control);
    this.wasInView = control !== null && isInView(control);
  }

  private handle(signal: PadSignal, now: number): void {
    if (signal.kind === "press") appSound.unlock();
    if (this.moves(signal) && this.findAgain()) return;
    if (signal.kind === "step") this.step(signal.by, signal.heading);
    else if (signal.kind === "held") {
      if (!this.tapKey("clear")) this.endTurn();
    }
    else if (now >= this.openTo || !this.answers(signal.button))
      this.presses[signal.button]();
  }

  private moves(signal: PadSignal): boolean {
    if (signal.kind !== "press") return signal.kind === "step";
    return USES_HIGHLIGHT.has(signal.button);
  }

  private answers(button: PadButton): boolean {
    return button === "a" || button === "b";
  }

  private readonly presses: Record<PadButton, () => void> = {
    a: () => { this.choose(); },
    b: () => { this.back(); },
    x: () => { this.tapKey("delete"); },
    y: () => { if (!this.tapKey("space")) this.lookAround(); },
    lb: () => { this.turn(-1); },
    rb: () => { this.turn(1); },
    view: () => { this.roaming = !this.roaming; },
    menu: () => { if (!this.tapKey("done")) this.openMenu(); },
    r3: () => { this.send({ kind: "whole-pitch" }); },
  };

  private tapKey(name: "space" | "delete" | "clear" | "done"): boolean {
    const key = this.place?.root.querySelector<HTMLElement>(`[data-pad-key=${name}]`);
    key?.click();
    return key !== null && key !== undefined;
  }

  private choose(): void {
    const { place, focused } = this;
    if (!place) {
      this.send({ kind: "press" });
      return;
    }
    if (!focused) return;
    activate(focused);
    const stays = focused.closest("[data-pad-commands=stay]") !== null;
    if (place.kind === "commands" && !stays) this.choosing = false;
  }

  private back(): void {
    const { place, focused } = this;
    if (!place) {
      if (this.peeking) this.peeking = false;
      else this.send({ kind: "back" });
    } else if (place.kind === "commands") this.choosing = false;
    else if (place.kind !== "screen") goBack(place.root, focused);
    else if (this.roaming) this.roaming = false;
    else backWithinApp();
  }

  private lookAround(): void {
    const { place } = this;
    if (!linkedBoard()) return;
    if (place?.kind === "dialog") this.peeking = !ownScreen(place);
    if (place && place.kind !== "commands") return;
    this.choosing = false;
    this.send({ kind: "sideline" });
  }

  private turn(by: 1 | -1): void {
    const { place, focused } = this;
    if (place && place.kind !== "commands") {
      this.focus(afterInOrder(focused, place.controls, by));
      return;
    }
    if (this.peeking) {
      this.peeking = false;
      return;
    }
    const commands = commandPlace();
    if (!commands) {
      this.send({ kind: "player", by });
      return;
    }
    this.choosing = true;
    this.focus(afterInOrder(focused, commands.controls, by));
  }

  private step(by: "stick" | "dpad", heading: PadHeading): void {
    const { place, focused } = this;
    if (!place || (place.kind === "commands" && by === "stick")) {
      this.choosing = false;
      this.send({ kind: "step", heading });
      return;
    }
    if (!focused) return;
    const way = cardinal(heading);
    if (way.x !== 0 && adjust(focused, way.x)) return;
    const next = neighbour(focused, place.controls, way);
    if (next) this.focus(next);
  }

  private endTurn(): void {
    if (this.place && this.place.kind !== "commands") return;
    findShown(HOLD_BUTTON)?.click();
  }

  private openMenu(): void {
    findShown(MENU_BUTTON)?.click();
  }

  private sweep({ look, zoom }: PadFrame, elapsed: number): void {
    if (zoom !== 0)
      this.send({ kind: "zoom", factor: Math.exp(zoom * ZOOM_PER_MS * elapsed) });
    if (look.x !== 0 || look.y !== 0) this.lookBy(look, LOOK_PX_PER_MS * elapsed);
  }

  private lookBy(look: Stick, px: number): void {
    const { place, focused } = this;
    const scroller =
      place && place.kind !== "commands" ? scrollerOf(focused ?? place.root) : null;
    if (scroller) scroller.scrollBy(look.x * px, look.y * px);
    else this.send({ kind: "look", x: look.x * px, y: look.y * px });
  }
}

import { GameEventNames } from "../types/events";
import type { GameEventMap } from "./EventBus";

const EVENT_NAMES = new Set<string>(Object.values(GameEventNames));
export const isEventName = (name: string): name is keyof GameEventMap => EVENT_NAMES.has(name);

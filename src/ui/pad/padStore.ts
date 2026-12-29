import { useSyncExternalStore } from "react";

export type PadPlace = "menu" | "commands" | "pitch";

export type PadFamily = "xbox" | "dualshock" | "playstation" | "nintendo";

interface PadView {
  readonly awake: boolean;
  readonly family: PadFamily;
  readonly place: PadPlace;
  readonly commands: boolean;
}

const FAMILIES: readonly [PadFamily, RegExp][] = [
  ["xbox", /xbox|xinput|045e/i],
  ["dualshock", /dualshock|05c4|09cc/i],
  ["playstation", /playstation|dualsense|dualshock|wireless controller|054c/i],
  ["nintendo", /nintendo|joy-con|pro controller|057e/i],
];

export function familyOf(id: string): PadFamily {
  return FAMILIES.find(([, pattern]) => pattern.test(id))?.[0] ?? "xbox";
}

const store: { view: PadView } = {
  view: { awake: false, family: "xbox", place: "menu", commands: false },
};
const listeners = new Set<() => void>();

export function showPad(next: PadView): void {
  const { view } = store;
  const same =
    next.awake === view.awake &&
    next.family === view.family &&
    next.place === view.place &&
    next.commands === view.commands;
  if (same) return;
  store.view = next;
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function whenPadSleeps(listener: () => void): () => void {
  return subscribe(() => {
    if (!store.view.awake) listener();
  });
}

export function usePad(): PadView {
  return useSyncExternalStore(subscribe, () => store.view);
}

import type { ActionType } from "../../types/events";

type Actions = ReadonlySet<ActionType>;

export type ListedActions = ReadonlyMap<string, Actions>;

export type Available = Pick<ListedActions, "get" | "has">;

export function availableLater(make: () => Available): Available {
  let made: Available | undefined;
  const list = () => (made ??= make());
  return { get: (id) => list().get(id), has: (id) => list().has(id) };
}

export const availableWith = (
  others: Available,
  own: string,
  actions: Actions
): Available => ({
  get: (id) => (id === own ? actions : others.get(id)),
  has: (id) => id === own || others.has(id),
});

export const availableWithout = (
  others: Available,
  left: string
): Available => ({
  get: (id) => (id === left ? undefined : others.get(id)),
  has: (id) => id !== left && others.has(id),
});

import type { Queued } from "./diceTrayController";

export function diceTrayStage(
  current: Queued | null
): "landed" | "in-air" | "empty" {
  if (!current) return "empty";
  return current.settled ? "landed" : "in-air";
}

export function showingBlock(current: Queued | null) {
  return current?.block && current.settled;
}

export function trayColors(current: Queued): string[] {
  const colors = new Map(current.rolls.map(({ team }) => [team.key, `#${team.primary.toString(16).padStart(6, "0")}`]));
  return [...colors.values()];
}

export function trayWidth(current: Queued | null): "wide" | "full" | undefined {
  const dice = current?.rolls.flatMap(({ values }) => values).length ?? 0;
  if (dice > 7) return "full";
  return dice > 4 ? "wide" : undefined;
}

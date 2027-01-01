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

const BOTH_TEAMS = "#e3b448";

export function trayColor(current: Queued): string {
  const [first, ...others] = current.rolls;
  const isMixed = others.some(({ team }) => team.key !== first.team.key);
  return isMixed ? BOTH_TEAMS : "#" + first.team.primary.toString(16).padStart(6, "0");
}

export function trayWidth(current: Queued | null): "wide" | "full" | undefined {
  const dice = current?.rolls.flatMap(({ values }) => values).length ?? 0;
  if (dice > 7) return "full";
  return dice > 4 ? "wide" : undefined;
}

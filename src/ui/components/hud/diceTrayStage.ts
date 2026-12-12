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

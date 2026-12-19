import { barricadeBetween } from "../../game/rules/pitchSquares";
import type { MoveStep } from "../../headless/protocol";
import type { Candidate } from "../candidates";
import type { Activation } from "./activations";

const nextTo = (a: MoveStep, b: MoveStep) => Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y)) === 1;

export function routeAhead({ intent }: Activation, step: Candidate | undefined): MoveStep[] | undefined {
  const command = step?.commands[0];
  const route = "route" in intent ? intent.route : null;
  if (command?.type !== "move" || !route || command.path.length !== 1) return undefined;
  const path = [...command.path];
  for (const square of route.path.slice(1)) {
    const from = path[path.length - 1];
    if (!from || !nextTo(from, square) || barricadeBetween(from, square)) break;
    path.push({ x: square.x, y: square.y });
  }
  return path.length > 1 ? path : undefined;
}

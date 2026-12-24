import { barricadeBetween } from "../../game/rules/pitchSquares";
import type { MoveStep } from "../../headless/protocol";
import type { Candidate } from "../candidates";
import type { CoachChoice } from "../coach";
import type { Activation } from "./activations";
import { squaresBeforeDice } from "./foundRoute";
import type { Route } from "./routes";

const nextTo = (a: MoveStep, b: MoveStep) => Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y)) === 1;

function oneSquareMove(step: Candidate | undefined): MoveStep | undefined {
  const command = step?.commands[0];
  if (command?.type !== "move" || command.path.length !== 1) return undefined;
  return command.path[0];
}

export function routeAhead({ intent }: Activation, step: Candidate | undefined): MoveStep[] | undefined {
  const first = oneSquareMove(step);
  const route = "route" in intent ? intent.route : null;
  if (!first || !route) return undefined;
  const path = [first];
  for (const square of route.path.slice(1)) {
    const from = path.at(-1);
    if (!from || !nextTo(from, square) || barricadeBetween(from, square)) break;
    path.push({ x: square.x, y: square.y });
  }
  return path.length > 1 ? path : undefined;
}

export function withOpenPath(step: CoachChoice | null, route: Route): CoachChoice | null {
  const openPath = step?.path?.slice(0, squaresBeforeDice(route)) ?? [];
  return step && openPath.length > 1 ? { ...step, openPath } : step;
}

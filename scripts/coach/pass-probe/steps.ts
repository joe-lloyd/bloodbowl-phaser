import { type Square } from "../../../src/simulation/ai/board";
import { type Route } from "../../../src/simulation/ai/routes";
import { type Candidate } from "../../../src/simulation/candidates";
import { type ActionType } from "../../../src/types/events";
import { type ChoiceKind } from "./observations";
import { type Step } from "./playouts";

const DECLARE = "declare-action";

const declare =
  (playerId: string, action: ActionType): Step =>
  (candidate) => {
    const command = candidate.commands[0];
    return (
      command.type === DECLARE &&
      command.playerId === playerId &&
      command.action === action &&
      command.blockReplacement === undefined
    );
  };

const passTo =
  (at: Square): Step =>
  (candidate) => {
    const command = candidate.commands[0];
    return command.type === "pass" && command.x === at.x && command.y === at.y && !command.hailMary;
  };

const moveTo =
  (playerId: string, at: Square): Step =>
  (candidate) => {
    const command = candidate.commands[0];
    return (
      command.type === "move" &&
      command.playerId === playerId &&
      command.path.length === 1 &&
      command.path[0]?.x === at.x &&
      command.path[0].y === at.y
    );
  };

const endActivation: Step = (candidate) => candidate.kind === "end-activation";

export const passSteps = (carrierId: string, at: Square): Step[] => [declare(carrierId, "pass"), passTo(at)];

export const rushSteps = (playerId: string, route: Route): Step[] => [
  declare(playerId, "move"),
  ...route.path.map((at) => moveTo(playerId, at)),
  endActivation,
];

export function kindOf(candidate: Candidate | undefined, carrierId: string | undefined): ChoiceKind {
  if (!candidate) return "other";
  if (candidate.kind === "end-turn") return "end-turn";
  const [command] = candidate.commands;
  if (command.type !== DECLARE) return "other";
  if (command.action === "pass") return "pass";
  if (command.action === "handoff") return "handoff";
  return command.playerId === carrierId ? "carrier" : "other";
}

export function declaredPlayer(candidate: Candidate | undefined): string | null {
  const command = candidate?.commands[0];
  return command?.type === DECLARE ? command.playerId : null;
}

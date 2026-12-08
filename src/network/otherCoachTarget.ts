import type { HeadlessCommand } from "../headless/protocol";
import type { Player } from "../types/Player";
import { isCommandOf } from "./commandKinds";

interface Square {
  x: number;
  y: number;
}

export interface OtherCoachTarget {
  from: Square;
  targets: Square[];
}

interface Aim {
  actorId: string;
  at: (string | Square)[];
}

function aimOf(command: HeadlessCommand): Aim | null {
  if (isCommandOf(command, ["block", "stab", "special-action"]))
    return { actorId: command.attackerId, at: [command.defenderId] };
  if (isCommandOf(command, ["multiple-block"]))
    return { actorId: command.attackerId, at: [command.defender1Id, command.defender2Id] };
  if (isCommandOf(command, ["handoff"])) return { actorId: command.playerId, at: [command.targetId] };
  if (isCommandOf(command, ["pass", "foul"]))
    return { actorId: command.playerId, at: [{ x: command.x, y: command.y }] };
  if (isCommandOf(command, ["throw-teammate", "throw-bomb"]))
    return { actorId: command.throwerId, at: [{ x: command.x, y: command.y }] };
  return null;
}

export function otherCoachTarget(
  command: HeadlessCommand,
  playerById: (id: string) => Player | undefined
): OtherCoachTarget | null {
  const aim = aimOf(command);
  const from = aim ? playerById(aim.actorId)?.gridPosition : undefined;
  if (!aim || !from) return null;
  const targets = aim.at
    .map((at) => (typeof at === "string" ? playerById(at)?.gridPosition : at))
    .filter((square) => square !== undefined)
    .map((square) => ({ ...square }));
  return targets.length > 0 ? { from: { ...from }, targets } : null;
}

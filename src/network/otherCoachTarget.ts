import type { HeadlessCommand } from "../headless/protocol";
import type { Player } from "../types/Player";
import type { TargetTone } from "../types/gameEvents/network";
import { isCommandOf } from "./commandKinds";

interface Square {
  x: number;
  y: number;
}

export interface OtherCoachTarget {
  tone: TargetTone;
  targets: Square[];
}

interface Aim {
  tone: TargetTone;
  at: (string | Square)[];
}

function aimOf(command: HeadlessCommand): Aim | null {
  if (isCommandOf(command, ["block", "stab", "special-action"])) return { tone: "attack", at: [command.defenderId] };
  if (isCommandOf(command, ["multiple-block"]))
    return { tone: "attack", at: [command.defender1Id, command.defender2Id] };
  if (isCommandOf(command, ["foul"])) return { tone: "attack", at: [{ x: command.x, y: command.y }] };
  if (isCommandOf(command, ["handoff"])) return { tone: "ball", at: [command.targetId] };
  if (isCommandOf(command, ["pass", "throw-teammate", "throw-bomb"]))
    return { tone: "ball", at: [{ x: command.x, y: command.y }] };
  return null;
}

export function otherCoachTarget(
  command: HeadlessCommand,
  playerById: (id: string) => Player | undefined
): OtherCoachTarget | null {
  const aim = aimOf(command);
  if (!aim) return null;
  const targets = aim.at
    .map((at) => (typeof at === "string" ? playerById(at)?.gridPosition : at))
    .filter((square) => square !== undefined)
    .map((square) => ({ ...square }));
  return targets.length > 0 ? { tone: aim.tone, targets } : null;
}

import {
  DECISION_REPLIES,
  type CommandResponse,
  type EmittedEvent,
  type HeadlessCommand,
  type PendingDecision,
} from "../headless/protocol";
import { engineDecision } from "../headless/pendingDecisions";
import { GameEventNames } from "../types/events";
import { type InvariantViolation } from "./invariants";

const ROLL_EVENTS: ReadonlySet<string> = new Set([
  GameEventNames.DiceRoll,
  GameEventNames.BlockDiceRolled,
  GameEventNames.ArmorRolled,
  GameEventNames.InjuryRolled,
  GameEventNames.KORecoveryRolled,
  GameEventNames.KickoffTableRolled,
]);

const KEY_FIELDS = ["attackerId", "defenderId", "playerId", "rollKind"] as const;

function field(raw: unknown, name: string): string {
  if (typeof raw !== "object" || raw === null) return "";
  const value: unknown = Reflect.get(raw, name);
  return typeof value === "string" ? value : "";
}

function decisionKey(raw: unknown): string {
  const parts = KEY_FIELDS.map((name) => field(raw, name)).filter(Boolean);
  return [field(raw, "type"), ...parts].join(":");
}

function openedBy(event: EmittedEvent): unknown {
  if (event.name === GameEventNames.DecisionRequested) return event.data;
  return engineDecision(event.name, event.data, () => undefined);
}

function answers(command: HeadlessCommand, open: PendingDecision | null): boolean {
  return open !== null && DECISION_REPLIES[command.type] === open.type;
}

interface Walk {
  open: unknown;
  readonly found: InvariantViolation[];
}

function violation(
  open: unknown,
  opened: unknown,
  event: EmittedEvent
): InvariantViolation | null {
  if (!open) return null;
  if (opened) {
    return decisionKey(opened) === decisionKey(open)
      ? null
      : {
          rule: "decision-replaced",
          message: `${decisionKey(opened)} was raised while ${decisionKey(open)} still waited for an answer`,
        };
  }
  return ROLL_EVENTS.has(event.name)
    ? {
        rule: "roll-while-decision-open",
        message: `${event.name} was rolled while ${decisionKey(open)} still waited for an answer`,
      }
    : null;
}

function step(walk: Walk, event: EmittedEvent): void {
  if (event.name === GameEventNames.DecisionResolved) {
    walk.open = null;
    return;
  }
  const opened = openedBy(event);
  const found = violation(walk.open, opened, event);
  if (found) walk.found.push(found);
  if (opened) walk.open = opened;
}

export function decisionOrderViolations(
  command: HeadlessCommand,
  pendingBefore: PendingDecision | null,
  response: Pick<CommandResponse, "events">
): InvariantViolation[] {
  const walk: Walk = {
    open: answers(command, pendingBefore) ? null : pendingBefore,
    found: [],
  };
  for (const event of response.events) step(walk, event);
  return walk.found;
}

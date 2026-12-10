import { type HeadlessCommand } from "./protocol";
import { DEPLOYMENT_ROLES } from "../types/SetupTypes";

type FieldKind =
  | "string"
  | "integer"
  | "boolean"
  | "boolean?"
  | "string?"
  | "integer?"
  | "path"
  | "formation"
  | "string-array"
  | "string-list";
type CommandShape = Record<string, FieldKind>;

const COMMAND_SHAPES: Record<string, CommandShape> = {
  "coin-flip": {},
  "ready-weather": { teamId: "string" },
  "start-setup": { kickingTeamId: "string" },
  "place-player": { playerId: "string", x: "integer", y: "integer" },
  "remove-player": { playerId: "string" },
  "swap-players": { player1Id: "string", player2Id: "string" },
  "apply-formation": { teamId: "string", formation: "formation" },
  "setup-concession": { teamId: "string", concede: "boolean" },
  "confirm-setup": { teamId: "string" },
  "select-kicker": { playerId: "string" },
  "kick-ball": { playerId: "string", x: "integer", y: "integer" },
  "kickoff-select-player": { playerId: "string" },
  "kickoff-move-player": { playerId: "string", x: "integer", y: "integer" },
  "kickoff-place-player": { playerId: "string", x: "integer", y: "integer" },
  "kickoff-confirm": {},
  "kickoff-skip": {},
  "kickoff-reselect": {},
  "declare-action": {
    playerId: "string",
    action: "string",
    razzleDazzle: "boolean?",
    against: "string?",
    teamMateMode: "string?",
  },
  "cancel-action": { playerId: "string" },
  move: { playerId: "string", path: "path" },
  fumblerooski: { playerId: "string", x: "integer", y: "integer" },
  jump: { playerId: "string", x: "integer", y: "integer" },
  "stand-up": { playerId: "string" },
  block: { attackerId: "string", defenderId: "string" },
  "multiple-block": {
    attackerId: "string",
    defender1Id: "string",
    defender2Id: "string",
  },
  pass: {
    playerId: "string",
    x: "integer",
    y: "integer",
    hailMary: "boolean?",
  },
  punt: { playerId: "string", x: "integer", y: "integer" },
  handoff: { playerId: "string", targetId: "string" },
  foul: { playerId: "string", x: "integer", y: "integer" },
  stab: { attackerId: "string", defenderId: "string" },
  "throw-teammate": {
    throwerId: "string",
    teammateId: "string",
    x: "integer",
    y: "integer",
    swoopFacing: "string?",
  },
  "throw-bomb": { throwerId: "string", x: "integer", y: "integer" },
  "ball-and-chain": { playerId: "string", x: "integer", y: "integer" },
  "keep-block-dice": { attackerId: "string" },
  "team-reroll-block": { attackerId: "string" },
  "pro-reroll-block": { attackerId: "string", dieIndex: "integer" },
  "brawler-reroll-block": { attackerId: "string" },
  "veteran-reroll-block": { attackerId: "string" },
  "special-action": {
    action: "string",
    attackerId: "string",
    defenderId: "string",
  },
  "end-activation": { playerId: "string" },
  "end-turn": {},
  "award-mvp": { teamId: "string", nominatedPlayerIds: "string-array" },
  "assign-awarded-touchdown": { playerId: "string" },
  "choose-block-result": { index: "integer" },
  "choose-push-direction": { x: "integer", y: "integer" },
  "choose-follow-up": { followUp: "boolean" },
  "use-reroll": { accept: "boolean" },
  "use-reaction": { accept: "boolean" },
  "choose-bite-target": { playerId: "string?" },
  "choose-interception": {},
  touchback: { playerId: "string" },
  "use-apothecary": { accept: "boolean" },
  "choose-inducement": {
    playerId: "string?",
    skill: "string?",
    stat: "string?",
    spell: "string?",
    x: "integer?",
    y: "integer?",
  },
  "choose-foul-assists": { count: "integer" },
  "move-reserve": { playerId: "string", x: "integer", y: "integer" },
  "keep-reserves": {},
  "lend-assists": { toAttacker: "string-list", toDefender: "string-list" },
  "offer-inducements": {},
  "select-inducement": {
    teamId: "string",
    inducement: "string",
    quantity: "integer",
  },
  "remove-inducement": { teamId: "string", inducement: "string" },
  "confirm-inducements": { teamId: "string" },
  state: {},
  "legal-actions": {},
} satisfies Record<HeadlessCommand["type"], CommandShape>;

function isSquare(value: unknown): boolean {
  return (
    typeof value === "object" &&
    value !== null &&
    "x" in value &&
    "y" in value &&
    Number.isSafeInteger(value.x) &&
    Number.isSafeInteger(value.y)
  );
}

function isNonEmptyArrayOf(
  value: unknown,
  isEntry: (entry: unknown) => boolean
): boolean {
  return Array.isArray(value) && value.length > 0 && value.every((element) => isEntry(element));
}

function isFormationPosition(position: unknown): boolean {
  return (
    typeof position === "object" &&
    position !== null &&
    "playerId" in position &&
    typeof position.playerId === "string" &&
    isSquare(position) &&
    (!("role" in position) ||
      DEPLOYMENT_ROLES.some((role) => role === position.role))
  );
}

const FIELD_CHECKS: Record<
  FieldKind,
  { valid: (value: unknown) => boolean; must: string }
> = {
  string: { valid: (v) => typeof v === "string", must: "must be a string" },
  boolean: { valid: (v) => typeof v === "boolean", must: "must be a boolean" },
  "string?": {
    valid: (v) => v === undefined || typeof v === "string",
    must: "must be a string when given",
  },
  "boolean?": {
    valid: (v) => v === undefined || typeof v === "boolean",
    must: "must be a boolean when given",
  },
  integer: { valid: Number.isInteger, must: "must be a whole number" },
  "integer?": {
    valid: (v) => v === undefined || Number.isSafeInteger(v),
    must: "must be a whole number when given",
  },
  path: {
    valid: (v) => isNonEmptyArrayOf(v, isSquare),
    must: "must be a non-empty {x,y}[] of whole squares",
  },
  formation: {
    valid: (v) => isNonEmptyArrayOf(v, isFormationPosition),
    must: "must be a non-empty formation on whole squares",
  },
  "string-array": {
    valid: (v) => isNonEmptyArrayOf(v, (entry) => typeof entry === "string"),
    must: "must be a non-empty string[]",
  },
  "string-list": {
    valid: (v) =>
      Array.isArray(v) && v.every((entry) => typeof entry === "string"),
    must: "must be a string[]",
  },
};

export function validateShape(command: unknown): string | null {
  if (typeof command !== "object" || command === null) {
    return "malformed-command: not an object";
  }
  const cmd = command as Record<string, unknown>;
  const shape =
    typeof cmd["type"] === "string" && cmd["type"] in COMMAND_SHAPES
      ? COMMAND_SHAPES[cmd["type"]]
      : undefined;
  if (!shape) {
    return `unknown-command-type: ${String(cmd["type"])}`;
  }
  for (const [field, kind] of Object.entries(shape)) {
    const check = FIELD_CHECKS[kind];
    if (!check.valid(cmd[field])) {
      return `malformed-command: '${field}' ${check.must}`;
    }
  }
  return null;
}

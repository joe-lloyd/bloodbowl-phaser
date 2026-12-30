import type { RuleBoard } from "./types";
import type { ScriptCommand as HeadlessCommand, CommandResponse, PendingDecision } from "./types";
import { type Player, PlayerStatus } from "../../types/Player";
import {
  type RuleConfig,
  type RuleOutcome,
  type ScriptResult,
  type DecisionPolicy,
} from "./types";
import { resolveReference, resolveCommandReferences } from "./references";
import { seatOf } from "../seating";

export function resolveRef(game: RuleBoard, ref: string): string {
  return resolveReference(game.ctx, ref);
}

function resolveCommand(
  game: RuleBoard,
  command: HeadlessCommand
): HeadlessCommand {
  return resolveCommandReferences(game.ctx, command);
}

type Decision<T extends PendingDecision["type"]> = Extract<
  PendingDecision,
  { type: T }
>;

function blockIndex(
  pending: Decision<"block-dice">,
  policy: DecisionPolicy
): number {
  if (!policy.preferBlockResult) return 0;
  const preferred = pending.options.findIndex(
    (o) => o.type === policy.preferBlockResult
  );
  return preferred === -1 ? 0 : preferred;
}

function touchbackAnswer(
  pending: Decision<"touchback">,
  game: RuleBoard
): HeadlessCommand | null {
  const team = seatOf(game.ctx.gameService.getSeating(), pending.teamId).team;
  const receiver = team.players.find(
    (p: Player) => p.gridPosition && p.status === PlayerStatus.ACTIVE
  );
  return receiver ? { type: "touchback", playerId: receiver.id } : null;
}

function rerollAnswer(policy: DecisionPolicy): HeadlessCommand {
  const setting = policy.acceptRerolls ?? true;
  if (setting === false) return { type: "use-reroll", accept: false };
  return {
    type: "use-reroll",
    accept: true,
    ...((typeof setting === "string") && { source: setting }),
  };
}

function interceptionAnswer(
  pending: Decision<"interception">,
  policy: DecisionPolicy
): HeadlessCommand {
  if (!(policy.acceptInterceptions ?? true)) {
    return { type: "choose-interception" };
  }
  const best = [...pending.candidates].sort(
    (a, b) => b.modifier - a.modifier
  )[0];
  return {
    type: "choose-interception",
    ...(best && { playerId: best.playerId }),
  };
}

function biteTargetAnswer(
  pending: Decision<"bite-target">,
  accept: boolean | undefined
): HeadlessCommand {
  const [first] = pending.targetIds;
  const target = accept === false && pending.purpose !== "squig-block" ? undefined : first;
  return target
    ? { type: "choose-bite-target", playerId: target }
    : { type: "choose-bite-target" };
}

function consentAnswer(
  pending: Decision<"follow-up" | "reaction" | "bite-target" | "apothecary">,
  policy: DecisionPolicy
): HeadlessCommand {
  switch (pending.type) {
    case "follow-up":
      return { type: "choose-follow-up", followUp: policy.followUp ?? true };
    case "reaction":
      return { type: "use-reaction", accept: policy.acceptReactions ?? true };
    case "bite-target":
      return biteTargetAnswer(pending, policy.acceptReactions);
    case "apothecary":
      return { type: "use-apothecary", accept: policy.useApothecary ?? false };
  }
}

function inducementAnswer(
  pending: Decision<"inducement-choice">
): HeadlessCommand {
  return pending.optional
    ? { type: "choose-inducement" }
    : {
        type: "choose-inducement",
        ...(pending.playerIds[0] && { playerId: pending.playerIds[0] }),
        ...(pending.skills?.[0] && { skill: pending.skills[0] }),
      };
}

export function answerDecision(
  pending: PendingDecision,
  game: RuleBoard,
  policy: DecisionPolicy
): HeadlessCommand | null {
  const custom = policy.custom?.(pending, game);
  if (custom !== undefined) return custom;

  return automaticAnswer(pending, game, policy);
}

function isConsentDecision(
  pending: PendingDecision
): pending is Decision<
  "follow-up" | "reaction" | "bite-target" | "apothecary"
> {
  return ["follow-up", "reaction", "bite-target", "apothecary"].includes(pending.type);
}

const PASSING_DECISIONS = new Set<PendingDecision["type"]>([
  "kickoff-event",
  "reserve-move",
  "cross-assist",
]);

function isPassingDecision(
  pending: PendingDecision
): pending is Decision<"kickoff-event" | "reserve-move" | "cross-assist"> {
  return PASSING_DECISIONS.has(pending.type);
}

function passingAnswer(
  pending: Decision<"kickoff-event" | "reserve-move" | "cross-assist">
): HeadlessCommand {
  switch (pending.type) {
    case "kickoff-event":
      return { type: "kickoff-skip" };
    case "reserve-move":
      return { type: "keep-reserves" };
    case "cross-assist":
      return { type: "lend-assists", toAttacker: [], toDefender: [] };
  }
}

function pushAnswer(pending: Decision<"push-direction">): HeadlessCommand {
  const [dir] = pending.options;
  if (!dir) throw new Error("Missing push direction");
  return { type: "choose-push-direction", x: dir.x, y: dir.y };
}

function automaticAnswer(
  pending: PendingDecision,
  game: RuleBoard,
  policy: DecisionPolicy
): HeadlessCommand | null {
  if (isConsentDecision(pending)) return consentAnswer(pending, policy);
  if (isPassingDecision(pending)) return passingAnswer(pending);
  switch (pending.type) {
    case "block-dice":
      return {
        type: "choose-block-result",
        index: blockIndex(pending, policy),
      };
    case "push-direction":
      return pushAnswer(pending);
    case "touchback":
      return touchbackAnswer(pending, game);
    case "reroll":
      return rerollAnswer(policy);
    case "interception":
      return interceptionAnswer(pending, policy);
    case "foul-assists":
      return { type: "choose-foul-assists", count: pending.available };
    case "inducement-choice":
      return inducementAnswer(pending);
  }
}

export async function playScript<Game extends RuleBoard>(config: RuleConfig, game: Game): Promise<ScriptResult<Game>> {
  const policy = config.decisionPolicy ?? {};
  const responses: CommandResponse[] = [];
  const decisions: PendingDecision[] = [];

  const execute = async (command: HeadlessCommand) => {
    const response = await game.execute(resolveCommand(game, command));
    responses.push(response);
    return response;
  };

  const steps = config.script ?? [];
  script: for (const step of steps) {
    let response = await execute(step);

    for (let guard = 0; response.pendingDecision && guard < 25; guard++) {
      decisions.push(response.pendingDecision);
      const reply = answerDecision(response.pendingDecision, game, policy);
      if (reply === null) break script;
      response = await execute(reply);
    }
  }

  return {
    game,
    responses,
    decisions,
    events: responses.flatMap((r) => r.events),
    snapshot: game.snapshot(),
  };
}

export interface FoundSeed {
  seed: number;
  result: ScriptResult;
}

export async function searchSeeds(
  config: RuleConfig,
  outcomeId: string,
  opts: {
    run: (config: RuleConfig, seed: number) => Promise<ScriptResult>;
    from?: number;
    limit?: number;
  }
): Promise<FoundSeed> {
  const outcome: RuleOutcome | undefined = config.outcomes.find(
    (o) => o.id === outcomeId
  );
  if (!outcome) {
    throw new Error(`config '${config.id}' has no outcome '${outcomeId}'`);
  }
  const { from, limit } = searchRange(config, opts);

  for (let seed = from; seed < from + limit; seed++) {
    const result = await opts.run(config, seed);
    if (outcome.matches(result)) return { seed, result };
  }
  throw new Error(
    `no seed in [${String(from)}, ${String(from + limit)}) produced outcome '${outcomeId}' ` +
      `for config '${config.id}'`
  );
}

function searchRange(
  config: RuleConfig,
  opts?: { from?: number; limit?: number }
) {
  return {
    from: opts?.from ?? config.seedSearch?.from ?? 1,
    limit: opts?.limit ?? config.seedSearch?.limit ?? 200,
  };
}

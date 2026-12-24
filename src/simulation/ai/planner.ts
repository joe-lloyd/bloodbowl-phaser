import { kickoffTurnOf } from "../../game/kickoff/kickRecord";
import { awaitingDeclaration } from "../../game/rules/awaitingDeclaration";
import { razzleIndex } from "./razzleChoices";
import {
  type HeadlessCommand,
  type PendingDecision,
} from "../../headless/protocol";
import { GamePhase } from "../../types/GameState";
import { PlayerStatus } from "../../types/Player";
import { type ActionType } from "../../types/events";

import { rollLabel } from "../../game/rules/rollTargets";
import { type Candidate } from "../candidates";
import { type ListedActions, availableLater } from "./available";
import { routeAhead, withOpenPath } from "./routeAhead";
import { type Coach, type CoachChoice, type CoachContext } from "../coach";
import { heuristicCoach } from "../coaches/heuristic";
import {
  type Activation,
  type Intent,
  type Available,
  activations,
  actorTurnLeft,
  aimsAt,
  continuationPlans,
  planIdentity,
} from "./activations";
import {
  type BallView,
  type Board,
  type FieldPlayer as Player,
  type Square,
  carriedBy,
  focusBall,
  key,
  readBoard,
} from "./board";
import { decide } from "./decisions";
import { kickChoice, kickoffMove, kickoffPick } from "./kickoffChoices";
import type { KickoffTurn } from "../../game/kickoff/kickoffTurn";
import {
  DEFAULT_WEIGHTS,
  GAME_TYPE_WEIGHTS,
  type GameTypeWeights,
  ROSTER_WEIGHTS,
  type RosterWeights,
  type Weights,
} from "./weights";
import { DEFAULT_GAME_TYPE } from "../../game/variants/gameTypes";
import { type RollTarget } from "./chance";
import { enumerateLegalActions } from "../../headless/legalActions";
import { setupChoice } from "./setupChoice";
import type { HeadlessGame } from "../../headless/HeadlessGame";
import { context as activationContext } from "./activationContext";
import {
  GAME_PLANS,
  type GamePlan,
  type Variety,
  choosePlan,
} from "./gamePlans";
import type { CoachRng } from "../rng";
import { seatOf } from "../../game/seating";
import {
  declaredReplacement,
  isReplacementStep,
  replacementNote,
} from "./replacementActivations";
import { bombStep } from "./bombActivations";

const END_ACTIVATION = "end-activation";

const THROW_TEAMMATE = "throw-teammate";

const ROLL_NAMES: Record<RollTarget["kind"], string> = {
  dodge: "Dodge",
  jump: "Jump",
  rush: "Rush",
  barricade: "Reckless crossing",
  pickup: "Pick up",
  secure: "Secure the Ball",
  catch: "Catch",
  pass: "Pass",
  throw: "Throw Team-mate",
  landing: "Landing",
};

export function noteFor(a: Activation): string {
  const what = {
    score: "runs in to score",
    carrier: "moves the ball carrier",
    pickup: "goes for the ball",
    "secure-ball": "secures the ball",
    gaze: "uses Hypnotic Gaze",
    "multiple-block": "blocks two opponents",
    handoff: "hands off",
    pass: hailMaryNote(a.intent),
    [THROW_TEAMMATE]: launchNote(a.intent),
    block: "blocks",
    foul: "fouls",
    blitz: "blitzes",
    reposition:
      a.intent.kind === "reposition" ? `moves to ${a.intent.role}` : "moves",
    punt: "punts",
    "ball-and-chain": "swings the ball and chain",
    fumblerooski: "leaves the ball for a team-mate",
    bomb: "throws a bomb",
    "stand-up": "stands up",
    replacement: replacementNote(a),
  }[a.intent.kind];
  const rolls = a.rolls.map((r) => rollLabel(ROLL_NAMES[r.kind], r.target));
  return rolls.length > 0 ? `${what} (${rolls.join(", ")})` : what;
}

export function availableActions(candidates: readonly Candidate[]): ListedActions {
  const out = new Map<string, Set<ActionType>>();
  for (const c of candidates) {
    const command = c.commands[0];
    if (command.type !== "declare-action") continue;
    const set = out.get(command.playerId) ?? new Set<ActionType>();
    set.add(command.action);
    out.set(command.playerId, set);
  }
  return out;
}

function commandIndex(
  candidates: readonly Candidate[],
  match: (command: HeadlessCommand) => boolean
): number {
  return candidates.findIndex((candidate) => match(candidate.commands[0]));
}

function stepChoice(a: Activation, candidates: readonly Candidate[]): CoachChoice | null {
  const index = nextStep(a, candidates);
  if (index < 0) return null;
  const path = routeAhead(a, candidates[index]);
  return { index, note: noteFor(a), ...(path && { path }) };
}

function nextStep(a: Activation, candidates: readonly Candidate[]): number {
  const { player, intent } = a;
  const next = "route" in intent ? intent.route?.path[0] : undefined;
  if (next) return movementStep(candidates, player.id, next);
  if ("target" in intent) {
    const up = standUpFirst(candidates, player);
    return up >= 0 ? up : targetedStep(candidates, player.id, intent);
  }
  if ("to" in intent) return transferStep(candidates, player.id, intent);
  if ("targets" in intent)
    return multipleBlockStep(candidates, player.id, intent.targets);
  if ("aim" in intent) return aimedStep(candidates, player.id, intent);
  return intent.kind === "stand-up" ? standUpStep(candidates, player.id) : -1;
}

const hailMaryNote = (intent: Intent): string =>
  intent.kind === "pass" && intent.hailMary
    ? "throws a Hail Mary Pass"
    : "throws a pass";

function launchNote(intent: Intent): string {
  if (intent.kind !== THROW_TEAMMATE) return "";
  const verb = intent.mode === "kick" ? "kicks" : "throws";
  return `${verb} ${intent.carrying ? "the ball carrier" : "a team-mate"}`;
}

function aimedStep(
  candidates: readonly Candidate[],
  id: string,
  intent: Extract<Intent, { aim: Square }>
): number {
  if (intent.kind === "bomb") return bombStep(candidates, id, intent.aim);
  return intent.kind === THROW_TEAMMATE
    ? thrownStep(candidates, id, intent)
    : facingStep(candidates, id, intent);
}

function facingStep(
  candidates: readonly Candidate[],
  id: string,
  { kind, aim }: Extract<Intent, { kind: "punt" | "ball-and-chain" | "fumblerooski" }>
): number {
  return commandIndex(
    candidates,
    (c) =>
      c.type === kind &&
      c.playerId === id &&
      c.x === aim.x &&
      c.y === aim.y
  );
}

function standUpStep(candidates: readonly Candidate[], id: string): number {
  return commandIndex(
    candidates,
    (c) => c.type === "stand-up" && c.playerId === id
  );
}

function standUpFirst(
  candidates: readonly Candidate[],
  player: Player
): number {
  if (player.status !== PlayerStatus.PRONE) return -1;
  return standUpStep(candidates, player.id);
}

function movementStep(
  candidates: readonly Candidate[],
  id: string,
  next: Square
): number {
  return commandIndex(
    candidates,
    (c) =>
      (c.type === "move" &&
        c.playerId === id &&
        c.path.length === 1 &&
        c.path[0]?.x === next.x &&
        c.path[0].y === next.y) ||
      (c.type === "jump" && c.playerId === id && c.x === next.x && c.y === next.y)
  );
}

type TargetIntent = Extract<Intent, { target: Player }>;

function targetedStep(
  candidates: readonly Candidate[],
  id: string,
  intent: TargetIntent
): number {
  const target = intent.target;
  const block = (c: HeadlessCommand) =>
    c.type === "block" && c.attackerId === id && c.defenderId === target.id;
  const matches = {
    block,
    blitz: block,
    gaze: (c: HeadlessCommand) =>
      c.type === "special-action" &&
      c.action === "gaze" &&
      c.attackerId === id &&
      c.defenderId === target.id,
    replacement: (c: HeadlessCommand) =>
      intent.kind === "replacement" && isReplacementStep(c, id, intent),
    foul: (c: HeadlessCommand) =>
      c.type === "foul" &&
      c.playerId === id &&
      c.x === target.gridPosition.x &&
      c.y === target.gridPosition.y,
  };
  return commandIndex(candidates, matches[intent.kind]);
}

function transferStep(
  candidates: readonly Candidate[],
  id: string,
  intent: Extract<Intent, { to: Player }>
): number {
  if (intent.kind === "handoff")
    return commandIndex(
      candidates,
      (c) =>
        c.type === "handoff" && c.playerId === id && c.targetId === intent.to.id
    );
  return commandIndex(
    candidates,
    (c) =>
      c.type === "pass" &&
      c.playerId === id &&
      c.x === intent.to.gridPosition.x &&
      c.y === intent.to.gridPosition.y &&
      (c.hailMary ?? false) === intent.hailMary
  );
}

function multipleBlockStep(
  candidates: readonly Candidate[],
  id: string,
  targets: [Player, Player]
): number {
  const [first, second] = targets;
  return commandIndex(
    candidates,
    (c) =>
      c.type === "multiple-block" &&
      c.attackerId === id &&
      ((c.defender1Id === first.id && c.defender2Id === second.id) ||
        (c.defender1Id === second.id && c.defender2Id === first.id))
  );
}

function thrownStep(
  candidates: readonly Candidate[],
  id: string,
  intent: Extract<Intent, { kind: typeof THROW_TEAMMATE }>
): number {
  return commandIndex(
    candidates,
    (c) =>
      c.type === THROW_TEAMMATE &&
      c.throwerId === id &&
      c.teammateId === intent.mate.id &&
      c.x === intent.aim.x &&
      c.y === intent.aim.y &&
      c.mode === intent.mode &&
      c.swoopFacing === intent.swoop
  );
}

export interface RetainedPlan {
  turn: string;
  possession: string;
  activation: Activation;
  turnLeft: number | null;
}

export interface PlannerCoach extends Coach {
  remember(game: HeadlessGame, activation: Activation): void;
  readonly memory: WeakMap<HeadlessGame, RetainedPlan>;
}

function turnKey(board: Board): string {
  const state = board.gs.getState();
  return `${state.turn.teamId}/${String(state.turn.turnNumber)}/${String(state.turn.isHalf2)}/${String(state.turn.extraTime)}/${String(kickoffTurnOf(state)?.event)}`;
}

function ballKey(ball: BallView): string {
  if (ball.kind === "carried") return ball.carrier.id;
  return ball.kind === "loose" ? `loose/${String(key(ball.at))}` : "none";
}

const possessionKey = (board: Board): string =>
  board.balls.map((ball) => ballKey(ball)).join("+");

interface CurrentIntentArgs {
  board: Board;
  stored: RetainedPlan | undefined;
  actor: Player;
  action: ActionType;
}

function currentIntent({
  board,
  stored,
  actor,
  action,
}: CurrentIntentArgs): Activation | null {
  if (!stored) return null;
  return stored.turn === turnKey(board) &&
    (stored.activation.intent.kind === "fumblerooski" ||
      stored.possession === possessionKey(board)) &&
    stored.activation.player.id === actor.id &&
    stored.activation.action === action
    ? stored.activation
    : null;
}

interface RetainedStepArgs {
  board: Board;
  w: Weights;
  actor: Player;
  plan: Activation;
  candidates: readonly Candidate[];
  continuations: () => readonly Activation[];
  skillPlans: boolean;
}

function activationDone(board: Board, actor: Player, intent: Intent): boolean {
  if (intent.kind === "fumblerooski") return !carriedBy(board, actor);
  return isTravelIntent(intent) && key(actor.gridPosition) === key(intent.route.to);
}

function retainedStep(args: RetainedStepArgs): CoachChoice | null {
  const { board, w, actor, plan, candidates, skillPlans } = args;
  if (actor.id !== plan.player.id) return null;
  const intent = plan.intent;
  if (activationDone(board, actor, intent)) {
    const end = candidates.findIndex((c) => c.kind === END_ACTIVATION);
    return end === -1 ? null : { index: end, note: noteFor(plan) };
  }
  if (!isTravelIntent(intent)) return resumeAction(args);
  const held = carriedBy(board, actor);
  const c = activationContext({
    board: held ? focusBall(board, held.id) : board,
    w: w,
    available: new Map(),
    skillPlans: skillPlans,
  });
  const routes =
    intent.kind === "reposition" ? c.moveRoutes(actor) : c.routes(actor);
  const route = routes.get(key(intent.route.to));
  if (!route || route.chance + 1e-9 < intent.route.chance) return null;
  const resumed: Activation = {
    ...plan,
    player: actor,
    intent: { ...intent, route },
    rolls: route.rolls,
  };
  return withOpenPath(stepChoice(resumed, candidates), route);
}

interface Choosing {
  plan: GamePlan;
  variety: Variety;
  rng: CoachRng;
}

export interface CreatePlannerCoachArgs {
  weights?: Weights;

  rosters?: RosterWeights;
  gameTypes?: GameTypeWeights;
  name?: string;
  skillPlans?: boolean;

  variety?: Variety;
}

export function createPlannerCoach(
  options: CreatePlannerCoachArgs = {}
): PlannerCoach {
  const w = options.weights ?? DEFAULT_WEIGHTS;
  const memory = new WeakMap<HeadlessGame, RetainedPlan>();
  const plans = new WeakMap<HeadlessGame, GamePlan>();
  const choosing = (context: CoachContext): Choosing | null => {
    const variety = options.variety;
    if (!variety) return null;
    let plan = plans.get(context.game);
    if (!plan) plans.set(context.game, (plan = context.rng.pick(GAME_PLANS)));
    return { plan, variety, rng: context.rng };
  };
  const remember = (game: HeadlessGame, activation: Activation) => {
    const board = readBoard(game, activation.player.teamId);
    memory.set(game, {
      turn: turnKey(board),
      possession: possessionKey(board),
      activation,
      turnLeft: null,
    });
  };
  return {
    name: options.name ?? "planner",
    remember,
    memory,
    async choose(context: CoachContext): Promise<CoachChoice> {
      const chosen = choosing(context);
      return (
        planChoice({
          context: context,
          w: weightsFor({ context, options, w, plan: chosen?.plan }),
          skillPlans: options.skillPlans ?? true,
          memory: memory,
          remember: remember,
          choosing: () => chosen,
        }) ?? heuristicCoach.choose(context)
      );
    },
  };
}

interface WeightsForArgs {
  context: Pick<CoachContext, "game" | "point">;
  options: CreatePlannerCoachArgs;
  w: Weights;
  plan: GamePlan | undefined;
}

export const plannerWeights = (
  context: Pick<CoachContext, "game" | "point">,
  options: CreatePlannerCoachArgs = {}
): Weights =>
  weightsFor({ context, options, w: options.weights ?? DEFAULT_WEIGHTS, plan: undefined });

function weightsFor({ context, options, w, plan }: WeightsForArgs): Weights {
  const { gameService } = context.game.ctx;
  const { team } = seatOf(gameService.getSeating(), context.point.teamId);
  const own = (options.rosters ?? ROSTER_WEIGHTS)[team.rosterName];
  const gameType = gameService.getState().gameType ?? DEFAULT_GAME_TYPE;
  const typed = (options.gameTypes ?? GAME_TYPE_WEIGHTS)[gameType];
  return own || typed || plan?.weights
    ? { ...w, ...typed, ...own, ...plan?.weights }
    : w;
}

interface PlanChoiceArgs {
  context: CoachContext;
  w: Weights;
  skillPlans: boolean;
  memory: WeakMap<HeadlessGame, RetainedPlan>;
  remember: (game: HeadlessGame, activation: Activation) => void;
  choosing: (context: CoachContext) => Choosing | null;
}

function planChoice({
  context,
  w,
  skillPlans,
  memory,
  remember,
  choosing,
}: PlanChoiceArgs): CoachChoice | null {
  const { game, point } = context;
  const candidates = point.candidates;
  const board = readBoard(game, point.teamId);

  if (point.pending)
    return pendingChoice({
      context,
      w,
      skillPlans,
      board,
      pending: point.pending,
      planned: memory.get(game)?.activation,
    });
  if (point.phase === GamePhase.SETUP) return setupChoice(context);
  if (point.phase === GamePhase.KICKOFF)
    return kickoffChoice(context, w, board);
  if (point.phase !== GamePhase.PLAY) return null;

  const state = board.gs.getState();
  const active = state.activePlayer;
  const actor = board.ours.find(
    (player) => player.id === active?.id && !awaitingDeclaration(state, player.id)
  );
  if (actor?.teamId === point.teamId && active?.action) {
    return activeChoice({
      context,
      w,
      skillPlans,
      memory,
      remember,
      choosing,
      board,
      actor,
      action: active.action,
    });
  }
  memory.delete(game);
  return declareChoice({
    board: board,
    w: w,
    candidates: candidates,
    skillPlans: skillPlans,
    selected: (activation) => {
      remember(game, activation);
    },
    choosing: choosing(context),
  });
}

interface PendingChoiceArgs {
  context: CoachContext;
  w: Weights;
  skillPlans: boolean;
  board: Board;
  pending: PendingDecision;
  planned: Activation | undefined;
}

function pendingChoice({
  context: { game, point },
  w,
  skillPlans,
  board,
  pending,
  planned,
}: PendingChoiceArgs): CoachChoice | null {
  const { candidates, teamId } = point;
  if (pending.type === "kickoff-event")
    return kickoffPick({ game, teamId, w, pending }, candidates);
  const index = decide({ board, pending, candidates, skillPlans, w, planned });
  return index === null ? null : { index };
}

function kickoffChoice(
  context: CoachContext,
  w: Weights,
  board: Board
): CoachChoice | null {
  const turn = kickoffTurnOf(board.gs.getState());
  return turn
    ? kickoffTurnChoice(context, w, turn)
    : kickChoice(board, context.point.candidates, w);
}

function kickoffTurnChoice(
  { game, point: { candidates, teamId } }: CoachContext,
  w: Weights,
  turn: KickoffTurn
): CoachChoice | null {
  const move = kickoffMove({
    game,
    teamId,
    w,
    turn,
    candidates,
    available: availableActions(candidates),
  });
  if (move.kind === "choice") return move.choice;
  const acting = candidates.some((c) => c.kind === END_ACTIVATION);
  if (move.kind === "plan") {
    const index = acting
      ? nextStep(move.plan, candidates)
      : declarationIndex(candidates, move.plan);
    if (index >= 0) return { index, note: move.note };
  }
  const done = acting ? END_ACTIVATION : "end-turn";
  const index = candidates.findIndex((c) => c.kind === done);
  return index === -1 ? null : { index };
}

function continueChoice(
  candidates: readonly Candidate[],
  plans: readonly Activation[]
): CoachChoice | null {
  const plan = plans[0];
  const step = plan ? stepChoice(plan, candidates) : null;
  if (step) return step;
  const end = candidates.findIndex((c) => c.kind === END_ACTIVATION);
  return end === -1 ? null : { index: end };
}

interface DeclareChoiceArgs {
  board: Board;
  w: Weights;
  candidates: readonly Candidate[];
  skillPlans: boolean;
  selected: (activation: Activation) => void;
  choosing: Choosing | null;
}

function declareChoice({
  board,
  w,
  candidates,
  skillPlans,
  selected,
  choosing,
}: DeclareChoiceArgs): CoachChoice | null {
  const plan = activations({
    board: board,
    w: w,
    available: availableActions(candidates),
    skillPlans: skillPlans,
  });
  const options: { activation: Activation; index: number }[] = [];
  for (const activation of plan) {
    const index = declarationIndex(candidates, activation);
    if (index < 0) continue;
    options.push({ activation, index });
    if (!choosing) break;
  }
  if (options.length === 0) {
    const end = candidates.findIndex(
      (c) => c.kind === "end-turn" || c.kind === END_ACTIVATION
    );
    return end === -1 ? null : { index: end };
  }
  const pick = choosing
    ? choosePlan({
        options: options,
        plan: choosing.plan,
        variety: choosing.variety,
        rng: choosing.rng,
      })
    : options[0];
  if (!pick) return null;
  selected(pick.activation);
  return { index: razzleIndex({ board, w, candidates, pick }), note: noteFor(pick.activation) };
}

export const plannerCoach = createPlannerCoach();

function resumeAction({
  plan,
  candidates,
  continuations,
}: RetainedStepArgs): CoachChoice | null {
  const resumed = continuations().find(
    (option) => planIdentity(option) === planIdentity(plan)
  );
  return resumed ? stepChoice(resumed, candidates) : null;
}

interface ActiveChoiceArgs extends PlanChoiceArgs {
  board: Board;
  actor: Player;
  action: ActionType;
}

function othersAvailable(game: HeadlessGame, actor: Player): Available {
  return new Map(
    enumerateLegalActions({ ctx: game.ctx, pending: null })
      .players.filter((p) => p.playerId !== actor.id)
      .map((p) => [p.playerId, new Set(p.actions)])
  );
}

interface ActivationPlansArgs {
  game: HeadlessGame;
  memory: WeakMap<HeadlessGame, RetainedPlan>;
  current: RetainedPlan | undefined;
  plan: Parameters<typeof continuationPlans>[0];
}

function activationPlans({
  game,
  memory,
  current,
  plan,
}: ActivationPlansArgs): Activation[] {
  if (!current || plan.board.balls.length !== 1) return continuationPlans(plan);
  const turnLeft = current.turnLeft ?? actorTurnLeft(plan);
  if (current.turnLeft === null) memory.set(game, { ...current, turnLeft });
  return continuationPlans({ ...plan, turnLeft });
}

function activeChoice({
  context: { game, point },
  w,
  skillPlans,
  memory,
  board,
  actor,
  action,
}: ActiveChoiceArgs): CoachChoice | null {
  const candidates = point.candidates;
  const retained = memory.get(game);
  const stored = currentIntent({
    board: board,
    stored: retained,
    actor: actor,
    action: action,
  });
  let plans: readonly Activation[] | null = null;
  const continuations = () =>
    (plans ??= activationPlans({
      game,
      memory,
      current: stored ? retained : undefined,
      plan: {
        board: board,
        w: w,
        player: actor,
        action: action,
        blitzBlockUsed: board.gs.hasUsedBlitzBlock(actor.id),
        available: availableLater(() => othersAvailable(game, actor)),
        skillPlans: skillPlans,
        turnLeft: null,
      },
    }));
  if (stored) {
    const choice = retainedStep({
      board: board,
      w: w,
      actor: actor,
      plan: stored,
      candidates: candidates,
      continuations: continuations,
      skillPlans: skillPlans,
    });
    if (choice) return choice;
    memory.delete(game);
  }
  return continueChoice(candidates, continuations());
}

export const travels = (plan: RetainedPlan | undefined): boolean =>
  plan !== undefined && isTravelIntent(plan.activation.intent);

function isTravelIntent(
  intent: Intent
): intent is Extract<Intent, { kind: "reposition" | "score" | "carrier" }> {
  return (
    intent.kind === "reposition" ||
    intent.kind === "score" ||
    intent.kind === "carrier"
  );
}

export function declarationIndex(
  candidates: readonly Candidate[],
  activation: Activation
): number {
  return candidates.findIndex((candidate) => {
    const command = candidate.commands[0];
    return (
      command.type === "declare-action" &&
      command.blockReplacement === declaredReplacement(activation) &&
      command.playerId === activation.player.id &&
      command.action === activation.action &&
      aimsAt(command.against, activation)
    );
  });
}

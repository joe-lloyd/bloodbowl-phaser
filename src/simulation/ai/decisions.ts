import { type PendingDecision } from "../../headless/protocol";
import { type BlockResultType } from "../../services/BlockResolutionService";
import { SkillType, hasSkill } from "../../types/Skills";
import { type Candidate } from "../candidates";
import {
  type Board,
  type FieldPlayer,
  carriedBy,
  carrierOf,
  distance,
  focusBall,
  key,
  middleRow,
  pitchCentre,
  type Square,
  standing,
  toGoal,
} from "./board";
import { hasBiteSupport } from "./feeding";
import { isThrallLineman } from "../../game/rules/bloodlust";
import { inducementChoice } from "./inducementChoices";
import { type PushLanding, pushLandingAt } from "../../game/rules/pitchSquares";
import {
  blockFaces,
  chooserFaces,
  keptType,
  defenderWrestles,
  takesWrestle,
} from "./wrestle";
import { dodgeOut } from "./chance";
import { pinKept } from "./chompPin";
import { hasTackleZone } from "../../types/Player";
import { type PendingOf, best, first } from "./decisionPicks";
import { crossAssistChoice, reserveChoice } from "./deathbowlChoices";
import { type Context, context, forActivation } from "./activationContext";
import { turnLeftFor } from "./activations";
import {
  type Activation,
  type Available,
  continuationPlans,
  planIdentity,
} from "./activations";
import { DesperateMeasure } from "../../game/inducements/desperateMeasures";
import type { ActionType } from "../../types/events";
import { DEFAULT_WEIGHTS, type Weights } from "./weights";
import { targetValue } from "./blockActivations";
import { reactionAnswer } from "./reactionChoices";
import { apothecaryChoice } from "./healingChoices";
import { foulAssistChoice, interceptionChoice } from "./actionChoices";
import { oneOffReaction } from "./measureChoices";
import { type Valuer } from "./playerWorth";
import { proPick } from "./proReroll";
import { frenzyPrice } from "./frenzy";

const USE_REROLL = "use-reroll";

const UNRELIABLE = [
  SkillType.ANIMAL_SAVAGERY,
  SkillType.BONE_HEAD,
  SkillType.REALLY_STUPID,
  SkillType.TAKE_ROOT,
  SkillType.UNCHANNELLED_FURY,
  SkillType.LONER,
];


const blitzing = (board: Board) =>
  board.gs.getState().activePlayer?.action === "blitz";

const attackerPicks = (pending: PendingOf<"block-dice">) =>
  pending.choiceStage !== "attacker-reroll";

function keptFace(
  pending: PendingOf<"block-dice">,
  rank: (type: BlockResultType) => number
): BlockResultType | null {
  return keptType(
    pending.options.map((option) => option.type),
    rank,
    attackerPicks(pending)
  );
}

type Pricing = (() => Context) | null;

interface ProArgs {
  price: Pricing;
  matchup: { attacker: FieldPlayer; defender: FieldPlayer };
  faces: ReturnType<typeof chooserFaces>;
  pending: PendingOf<"block-dice">;
  candidates: readonly Candidate[];
}

function proChoice({ price, matchup, faces, pending, candidates }: ProArgs) {
  const { attacker, defender } = matchup;
  const offered = pending.proAvailable === true || pending.brawlerAvailable === true;
  if (!price || !offered || attacker.teamId === defender.teamId) return null;
  const c = price();
  return proPick(
    {
      faces,
      gain: targetValue(c, attacker, defender),
      stripGain: c.w.ballLoss,
      loss: c.turnover + c.w.ownDown,
      attackerPicks: attackerPicks(pending),
    },
    pending,
    candidates
  );
}

const commandIs = (type: Candidate["commands"][0]["type"]) => (c: Candidate) =>
  c.commands[0].type === type;

function freeRerollFirst(
  candidates: readonly Candidate[],
  pro: () => number | null
): number | null {
  return (
    first(candidates, commandIs("veteran-reroll-block")) ??
    pro() ??
    first(candidates, commandIs("brawler-reroll-block")) ??
    first(candidates, commandIs("team-reroll-block"))
  );
}

interface BlockDiceArgs {
  board: Board;
  pending: PendingOf<"block-dice">;
  candidates: readonly Candidate[];
  price: Pricing;
}

function blockDiceChoice({
  board,
  pending,
  candidates,
  price,
}: BlockDiceArgs): number | null {
  const attacker = board.everyone.find((p) => p.id === pending.attackerId);
  const defender = board.everyone.find((p) => p.id === pending.defenderId);
  if (!attacker || !defender)
    throw new Error("Block decision players must be on the pitch");
  const faces = chooserFaces(board, {
    attacker,
    defender,
    blitz: blitzing(board),
  });
  const rank = (type: BlockResultType) => faces[type].rank;
  const weAttack = attacker.teamId === board.us;
  const kept = keptFace(pending, rank);
  const pro = () =>
    weAttack
      ? proChoice({
          price,
          matchup: { attacker, defender },
          faces,
          pending,
          candidates,
        })
      : null;

  if (weAttack && kept !== null && faces[kept].attackerDown) {
    const reroll = freeRerollFirst(candidates, pro);
    if (reroll !== null) return reroll;
  }
  const proReroll = pro();
  if (proReroll !== null) return proReroll;
  if (!attackerPicks(pending))
    return first(candidates, commandIs("keep-block-dice"));
  return best(candidates, (c) => {
    const command = c.commands[0];
    if (command.type !== "choose-block-result") return;
    const option = pending.options[command.index];
    if (!option) return;
    const r = rank(option.type);
    return weAttack ? r : -r;
  });
}

const OFF_PITCH_PUSH: Record<Exclude<PushLanding, "pitch">, number> = {
  crowd: 200,
  pit: 200,
  wall: 100,
};

interface PushArgs {
  board: Board;
  pending: PendingOf<"push-direction">;
  candidates: readonly Candidate[];
  price: Pricing;
}

function pushChoice({
  board,
  pending,
  candidates,
  price,
}: PushArgs): number | null {
  const defender = board.everyone.find((p) => p.id === pending.defenderId);
  if (!defender) return null;
  const from = defender.gridPosition;
  const pushingThem = defender.teamId !== board.us;
  const scoring =
    standing(defender) &&
    carriedBy(board, defender) &&
    staysUp(board, pending, defender);
  const frenzy =
    price && pending.afterPush === "frenzy"
      ? frenzyPrice(price(), pending.attackerId, defender)
      : () => 0;
  const marking = markingPrice(board, pending, price);
  const pinned = pinPrice(board, pending, price);
  return best(candidates, (c) => {
    const command = c.commands[0];
    if (command.type !== "choose-push-direction") return;
    const square = { x: command.x, y: command.y };
    const landing = pushLandingAt(from, square);
    if (landing !== "pitch") return pushingThem ? OFF_PITCH_PUSH[landing] : NaN;
    if (scoring && toGoal(board, square, defender.teamId) === 0)
      return pushingThem ? -Number.MAX_VALUE : Number.MAX_VALUE;
    const wide = wideness(board, square) * 2;
    const value = pushingThem
      ? wide - marking(square) + pinned(square)
      : -wide - board.marks.getUint8(key(square));
    return value + frenzy(square);
  });
}

interface Marker {
  defender: FieldPlayer;
  carrier: FieldPlayer;
}

function readyCarrier(board: Board): FieldPlayer | undefined {
  const carrier = carrierOf(board);
  if (carrier?.teamId !== board.us || !standing(carrier)) return undefined;
  const { turn, activePlayer } = board.gs.getState();
  const acted =
    turn.activatedPlayerIds.has(carrier.id) || activePlayer?.id === carrier.id;
  return acted ? undefined : carrier;
}

function staysUp(
  board: Board,
  pending: PendingOf<"push-direction">,
  defender: FieldPlayer
) {
  if (pending.afterPush) return pending.afterPush !== "down";
  if (pending.resultType === "push") return true;
  const attacker = board.everyone.find((p) => p.id === pending.attackerId);
  return (
    pending.resultType === "pow-dodge" &&
    attacker !== undefined &&
    blockFaces(board, { attacker, defender })["pow-dodge"].knockdown < 1
  );
}

function soleMarker(
  board: Board,
  pending: PendingOf<"push-direction">
): Marker | null {
  const defender = board.theirs.find((p) => p.id === pending.defenderId);
  const carrier = readyCarrier(board);
  if (!defender || !carrier || !hasTackleZone(defender)) return null;
  if (!staysUp(board, pending, defender)) return null;
  const at = carrier.gridPosition;
  const marks = distance(defender.gridPosition, at) === 1 ? 1 : 0;
  return board.marks.getUint8(key(at)) > marks ? null : { defender, carrier };
}

function markingPrice(
  board: Board,
  pending: PendingOf<"push-direction">,
  price: Pricing
): (square: Square) => number {
  const marker = price && soleMarker(board, pending);
  if (!marker) return () => 0;
  const c = price();
  const { carrier } = marker;
  const cost = (1 - dodgeOut(carrier)) * (c.turnover + c.w.ballLoss);
  return (square) => (distance(square, carrier.gridPosition) === 1 ? cost : 0);
}

function pinPrice(
  board: Board,
  pending: PendingOf<"push-direction">,
  price: Pricing
): (square: Square) => number {
  const defender = board.theirs.find((p) => p.id === pending.defenderId);
  return price && defender ? pinKept(board, defender, price) : () => 0;
}

function wideness(board: Board, square: Square): number {
  return board.rivals.length === 1
    ? Math.abs(square.y - middleRow())
    : distance(square, pitchCentre());
}

function keepsFood(board: Board, attacker: FieldPlayer | undefined): boolean {
  return (
    !!attacker &&
    !!board.gs.getState().activePlayer?.bloodlustUnsated &&
    hasBiteSupport(board, attacker, attacker.gridPosition)
  );
}

function carrierFollows(board: Board, attacker: FieldPlayer, to: Square): boolean {
  if (toGoal(board, to, attacker.teamId) !== 0) return false;
  const active = board.gs.getState().activePlayer;
  if (active?.id !== attacker.id || !active.bloodlustUnsated) return true;
  return hasBiteSupport(board, attacker, to);
}

function followUpChoice(
  board: Board,
  pending: PendingOf<"follow-up">,
  candidates: readonly Candidate[]
): number | null {
  const carrier = carrierOf(board);
  const attacker = board.everyone.find((p) => p.id === pending.attackerId);
  const corner =
    carrier &&
    attacker &&
    carrier.teamId === board.us &&
    carrier.id !== attacker.id &&
    distance(carrier.gridPosition, attacker.gridPosition) === 1;
  const follow =
    attacker && carriedBy(board, attacker)
      ? carrierFollows(board, attacker, pending.targetSquare)
      : !corner && !keepsFood(board, attacker);
  return first(
    candidates,
    (c) =>
      c.commands[0].type === "choose-follow-up" &&
      c.commands[0].followUp === follow
  );
}

function touchbackChoice(
  board: Board,
  candidates: readonly Candidate[]
): number | null {
  return best(candidates, (c) => {
    const command = c.commands[0];
    if (command.type !== "touchback") return;
    const p = board.gs.getPlayerById(command.playerId);
    if (!p?.gridPosition) return;
    const unreliable = UNRELIABLE.some((skill) => hasSkill(p.skills, skill));
    return (
      -board.marks.getUint8(key(p.gridPosition)) * 10 -
      (unreliable ? 30 : 0) +
      p.stats.MA -
      p.stats.AG * 2 -
      toGoal(board, p.gridPosition) * 0.1
    );
  });
}

function rerollChoice(
  pending: PendingOf<"reroll">,
  candidates: readonly Candidate[],
  skillPlans: boolean
): number | null {
  const find = (test: (c: Candidate) => boolean) => first(candidates, test);
  if (skillPlans && pending.rollKind === "gaze")
    return find(
      (c) => c.commands[0].type === USE_REROLL && !c.commands[0].accept
    );
  return (
    find(
      (c) =>
        c.commands[0].type === USE_REROLL &&
        c.commands[0].accept &&
        c.commands[0].source !== "team"
    ) ?? find((c) => c.commands[0].type === USE_REROLL && c.commands[0].accept)
  );
}

const carrierIds = (board: Board): ReadonlySet<string> =>
  new Set(board.balls.flatMap((ball) => (ball.kind === "carried" ? [ball.carrier.id] : [])));

function biteChoice(
  board: Board,
  candidates: readonly Candidate[]
): number | null {
  const carriers = carrierIds(board);
  const bitten = (c: Candidate) =>
    c.commands[0].type === "choose-bite-target"
      ? c.commands[0].playerId
      : undefined;
  return (
    first(candidates, (c) => {
      const id = bitten(c);
      return id !== undefined && !carriers.has(id);
    }) ??
    first(candidates, (c) => !!bitten(c))
  );
}

interface SkillReactionChoiceArgs {
  board: Board;
  pending: PendingOf<"reaction">;
  candidates: readonly Candidate[];
  price: Pricing;
  planned: Activation | undefined;
}

const reactionPick = (candidates: readonly Candidate[], accept: boolean) =>
  first(
    candidates,
    (c) => c.commands[0].type === "use-reaction" && c.commands[0].accept === accept
  );

function skillReactionChoice({
  board,
  pending,
  candidates,
  price,
  planned,
}: SkillReactionChoiceArgs): number | null {
  if (pending.skill === SkillType.WRESTLE)
    return wrestleChoice(board, pending, candidates);
  if (!price) return null;
  if (pending.skill === SkillType.BLOODLUST)
    return bloodlustChoice(board, pending, candidates);
  if (pending.skill === DesperateMeasure.SET_PIECE)
    return reactionPick(candidates, pricedWithSetPiece(price(), pending, planned));
  const c = price();
  const accept =
    reactionAnswer(c, pending) ?? oneOffReaction(c, pending, planned);
  return accept === null ? null : reactionPick(candidates, accept);
}

function pricedWithSetPiece(
  c: Context,
  pending: PendingOf<"reaction">,
  planned: Activation | undefined
): boolean {
  const passer = c.board.ours.find((p) => p.id === pending.playerId);
  if (!passer) return false;
  const passes = continuationPlans({
    board: c.board,
    w: c.w,
    player: passer,
    action: "pass",
    blitzBlockUsed: false,
    available: c.available,
    skillPlans: c.skillPlans,
    turnLeft: null,
  }).filter((plan) => plan.intent.kind === "pass");
  const thrown =
    passes.find(
      (plan) =>
        planned !== undefined && planIdentity(plan) === planIdentity(planned)
    ) ?? passes[0];
  return thrown?.intent.kind === "pass" && thrown.intent.setPiece;
}

function bloodlustChoice(
  board: Board,
  pending: PendingOf<"reaction">,
  candidates: readonly Candidate[]
): number | null {
  const player = board.ours.find((p) => p.id === pending.playerId);
  if (!player) return null;
  const declines = pending.prompt.includes("change the declared action")
    ? keepsFedAction(board, player)
    : sparesCarrier(board, player);
  return declines ? reactionPick(candidates, false) : null;
}

function keepsFedAction(board: Board, player: FieldPlayer): boolean {
  const action = board.gs.getState().activePlayer?.action;
  return (
    !!action &&
    KEEPS_ACTION_WHEN_FED.has(action) &&
    hasBiteSupport(board, player, player.gridPosition)
  );
}

function wrestleChoice(
  board: Board,
  pending: PendingOf<"reaction">,
  candidates: readonly Candidate[]
): number | null {
  const attacker = board.everyone.find(
    (p) => p.id === board.gs.getState().activePlayer?.id
  );
  const self = board.everyone.find((p) => p.id === pending.playerId);
  if (!attacker || !self) return null;
  const defender = board.everyone.find((p) => p.id === pending.opponentId);
  const accept =
    self.id === attacker.id
      ? !!defender && takesWrestle(board, self, defender)
      : defenderWrestles(attacker, self);
  return reactionPick(candidates, accept);
}

function sparesCarrier(board: Board, player: FieldPlayer): boolean {
  const thralls = board.ours.filter(
    (p) => isThrallLineman(p) && distance(p.gridPosition, player.gridPosition) === 1
  );
  const [only] = thralls;
  return thralls.length === 1 && only !== undefined && carrierIds(board).has(only.id);
}

const KEEPS_ACTION_WHEN_FED = new Set<string>(["gaze", "block"]);

interface DecideArgs {
  board: Board;
  pending: PendingDecision;
  candidates: readonly Candidate[];
  skillPlans?: boolean;
  w?: Weights;
  planned?: Activation | undefined;
}

function waiting(board: Board): Available {
  const state = board.gs.getState();
  if (state.turn.teamId !== board.us) return new Map();
  const acted = state.turn.activatedPlayerIds;
  return new Map(
    board.ours
      .filter((p) => p.id !== state.activePlayer?.id && !acted.has(p.id))
      .map((p) => [p.id, new Set<ActionType>(["move"])])
  );
}

const valuer = (board: Board, args: DecideArgs): Valuer => ({
  board,
  w: args.w ?? DEFAULT_WEIGHTS,
});

function pricing(board: Board, args: DecideArgs): Pricing {
  if (args.skillPlans === false) return null;
  const w = args.w ?? DEFAULT_WEIGHTS;
  let made: Context | undefined;
  return () => (made ??= turnPricing(board, w));
}

function turnPricing(board: Board, w: Weights): Context {
  const c = context({ board, w, available: waiting(board) });
  const id = board.gs.getState().activePlayer?.id;
  const actor = board.ours.find((p) => p.id === id);
  return actor ? forActivation(c, actor, turnLeftFor(c, actor)) : c;
}

function involvedIds(pending: PendingDecision): string[] {
  const ids: string[] = [];
  if ("attackerId" in pending) ids.push(pending.attackerId);
  if ("defenderId" in pending) ids.push(pending.defenderId);
  if ("playerId" in pending) ids.push(pending.playerId);
  return ids;
}

function decisionBoard(board: Board, pending: PendingDecision): Board {
  if (board.balls.length === 1) return board;
  const active = board.gs.getState().activePlayer?.id;
  const ids = new Set([...involvedIds(pending), ...(active === undefined ? [] : [active])]);
  const held = board.balls.find(
    (ball) => ball.kind === "carried" && ids.has(ball.carrier.id)
  );
  return held ? focusBall(board, held.id) : board;
}

export function decide(args: DecideArgs): number | null {
  const { pending, candidates, skillPlans = true } = args;
  const board = decisionBoard(args.board, pending);
  if (isOtherDecision(pending))
    return otherDecision(valuer(board, args), pending, candidates);
  const price = pricing(board, args);
  switch (pending.type) {
    case "block-dice":
      return blockDiceChoice({ board, pending, candidates, price });
    case "reroll":
      return rerollChoice(pending, candidates, skillPlans);
    case "push-direction":
      return pushChoice({ board, pending, candidates, price });
    case "follow-up":
      return followUpChoice(board, pending, candidates);
    case "touchback":
      return touchbackChoice(board, candidates);
    case "bite-target":
      return biteChoice(board, candidates);
    case "reaction":
      return skillReactionChoice({
        board,
        pending,
        candidates,
        price,
        planned: args.planned,
      });
  }
}

function otherDecision(
  v: Valuer,
  pending: PendingOf<
    | "interception"
    | "apothecary"
    | "foul-assists"
    | "inducement-choice"
    | "kickoff-event"
    | "reserve-move"
    | "cross-assist"
  >,
  candidates: readonly Candidate[]
): number | null {
  const { board } = v;
  switch (pending.type) {
    case "interception":
      return interceptionChoice(v, pending, candidates);
    case "foul-assists":
      return foulAssistChoice(turnPricing(board, v.w), pending, candidates);
    case "apothecary":
      return apothecaryChoice(v, pending, candidates);
    case "inducement-choice":
      return inducementChoice(v, pending, candidates);
    case "reserve-move":
      return reserveChoice(board, pending, candidates);
    case "cross-assist":
      return crossAssistChoice(board, pending, candidates);
    case "kickoff-event":
      return null;
  }
}

function isOtherDecision(
  pending: PendingDecision
): pending is PendingOf<
  | "interception"
  | "apothecary"
  | "foul-assists"
  | "inducement-choice"
  | "kickoff-event"
  | "reserve-move"
  | "cross-assist"
> {
  return (
    pending.type === "interception" ||
    pending.type === "apothecary" ||
    pending.type === "foul-assists" ||
    pending.type === "inducement-choice" ||
    pending.type === "kickoff-event" ||
    pending.type === "reserve-move" ||
    pending.type === "cross-assist"
  );
}

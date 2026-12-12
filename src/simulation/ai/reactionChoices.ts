import { projectedBlock } from "./blockStrength";
import {
  type FieldPlayer as Player,
  type Square,
  carriedBy,
  distance,
  firstBall,
  mapBalls,
  projectBoard,
  standing,
  toGoal,
} from "./board";
import { type Context } from "./activationContext";
import { type PendingOf } from "./decisionPicks";
import { SkillType, hasSkill } from "../../types/Skills";
import { BLOCK_REPLACEMENTS } from "../../types/BlockReplacement";
import { hasTackleZone } from "../../types/Player";
import { dumpOffTarget } from "../../game/managers/BlockManager";
import { hitAndRunSquares } from "../../game/managers/BlockActivation";
import { kickoffOnTheBallPath } from "../../game/managers/ballPaths";
import {
  type OnTheBallStep,
  onTheBallSteps,
} from "../../game/operations/PassOperation";
import { pairSeating, pairTeams } from "../../game/seating";
import { catchTarget } from "../../game/rules/rollPreview";
import { requiredRoll } from "../../game/rules/rollTargets";
import {
  type Chance,
  CERTAIN,
  IMPOSSIBLE,
  d6,
  passRoll,
  rollChance,
  withReroll,
} from "./chance";
import { passOdds } from "./throwSpots";
import { blockFaces } from "./wrestle";
import { passRange } from "./passRange";
import { carrierSquare } from "./ballActivations";
import { roleSquares, roleValues, squareWorth } from "./repositionActivations";
import { foulAt } from "./foulActivations";
import { replacementDown } from "./replacementActivations";
import { continuation } from "./activations";
import { rerollsScatter } from "./bullseyeChoice";

type Reaction = PendingOf<"reaction">;

const ours = (c: Context, id: string | undefined) =>
  c.board.ours.find((p) => p.id === id);
const theirs = (c: Context, id: string | undefined) =>
  c.board.theirs.find((p) => p.id === id);
const activeId = (c: Context) => c.board.gs.getState().activePlayer?.id;

interface SkillRoll {
  player: Player;
  skill: SkillType;
}

const rerollReady = (c: Context, { player, skill }: SkillRoll) =>
  hasSkill(player.skills, skill) &&
  c.board.gs.getRerollArbiter().skillRerollAvailable(player, skill);

function skillReroll(c: Context, roll: SkillRoll, p: Chance) {
  return rerollReady(c, roll) ? withReroll(p) : p;
}

function shadows(c: Context, pending: Reaction): boolean | null {
  const self = ours(c, pending.playerId);
  const mover = theirs(c, pending.opponentId);
  const to = pending.square;
  if (!self || !mover || !to) return null;
  if (carriedBy(c.board, self)) return false;
  const projected = projectBoard(c.board, [{ player: mover, at: to }]);
  const moved = projected.theirs.find((p) => p.id === mover.id) ?? mover;
  const board = {
    ...projected,
    balls: mapBalls(c.board, (ball) =>
      ball.kind === "carried" && ball.carrier.id === mover.id
        ? { ...ball, at: to, carrier: moved }
        : ball
    ),
  };
  const role = roleValues(self, roleSquares({ ...c, board }));
  return role(mover.gridPosition) >= role(self.gridPosition);
}

function blitzLeft(c: Context, attacker: Player): number {
  if (c.board.gs.getState().activePlayer?.action !== "blitz") return 0;
  const plan = continuation({
    board: c.board,
    w: c.w,
    player: attacker,
    action: "blitz",
    blitzBlockUsed: true,
    available: c.available,
    skillPlans: c.skillPlans,
    turnLeft: null,
  });
  return Math.max(0, plan?.value ?? 0);
}

function pileDrives(c: Context, pending: Reaction): boolean | null {
  const attacker = ours(c, pending.playerId);
  const target = theirs(c, pending.opponentId);
  if (!attacker || !target) return null;
  const at = attacker.gridPosition;
  const foul = foulAt({ c, fouler: attacker, target, at });
  const placedProne =
    squareWorth(c, attacker, roleSquares(c))(at) + c.w.standUp;
  const dropped = carriedBy(c.board, attacker)
    ? c.turnover + c.w.ballLoss
    : 0;
  return foul > placedProne + dropped + blitzLeft(c, attacker);
}

interface ThreatenedPlayer {
  attacker: Player;
  defender: Player;
}

function losesBallOrFalls(
  board: Context["board"],
  { attacker, defender }: ThreatenedPlayer,
  stage: "declared" | "relocated" = "declared"
): Chance {
  const active = board.gs.getState().activePlayer;
  const replacement =
    active?.blockReplacement ??
    BLOCK_REPLACEMENTS.find((r) => r === active?.action);
  if (replacement) return replacementDown(replacement, attacker, defender);
  if (active?.action !== "block" && active?.action !== "blitz") return 0;
  const matchup = { attacker, defender, blitz: active.action === "blitz" };
  const odds = projectedBlock(board, matchup, stage);
  return odds.knockdown + odds.strip;
}

function dumpOffCompletes(c: Context, passer: Player, receiver: Player) {
  const range = passRange(passer.gridPosition, receiver.gridPosition);
  if (!range) return 0;
  const aim = receiver.gridPosition;
  const opponents = c.board.theirs;
  const odds = passOdds(c, { thrower: passer, mate: receiver, aim, range, opponents });
  const ready = rerollReady(c, { player: passer, skill: SkillType.PASS });
  const thrown = rollChance(
    passRoll(passer, odds.target, odds.strays),
    ready ? CERTAIN : IMPOSSIBLE
  );
  const state = c.board.gs.getState();
  const caught = d6(catchTarget(receiver, opponents, state, "pass"));
  return (
    thrown * skillReroll(c, { player: receiver, skill: SkillType.CATCH }, caught)
  );
}

function dumpsOff(c: Context, pending: Reaction): boolean | null {
  const passer = ours(c, pending.playerId);
  const attacker = theirs(c, activeId(c));
  if (!passer || !attacker) return null;
  const receiver = ours(c, dumpOffTarget(passer, c.board.everyone)?.receiver?.id);
  if (!receiver) return false;
  const kept = dumpOffCompletes(c, passer, receiver);
  return kept > 1 - losesBallOrFalls(c.board, { attacker, defender: passer });
}

function hitsAndRuns(c: Context, pending: Reaction): boolean | null {
  const self = ours(c, pending.playerId);
  const [to] = self ? hitAndRunSquares(self, c.board.everyone) : [];
  if (!self || !to) return null;
  const from = self.gridPosition;
  if (carriedBy(c.board, self))
    return (
      toGoal(c.board, to) === 0 ||
      carrierSquare(c, to, self) > carrierSquare(c, from, self)
    );
  const worth = squareWorth(c, self, roleSquares(c));
  return worth(to) > worth(from);
}

function kickoffRun(c: Context, pending: Reaction): boolean | null {
  const { board } = c;
  const self = ours(c, pending.playerId);
  const ball = firstBall(board);
  const seating = board.gs.getSeating();
  if (!self || ball.kind === "none" || seating.kind !== "pair") return null;
  const [home, away] = pairTeams(pairSeating(seating));
  const path = kickoffOnTheBallPath(self, {
    players: board.everyone,
    opponents: away.id === board.us ? home : away,
    isTeam1Kicking: away.id === board.us,
    ball: ball.at,
  });
  const end = path.at(-1);
  if (!end) return null;
  return distance(end, ball.at) < distance(self.gridPosition, ball.at);
}

interface Run {
  self: Player;
  end: Square;
  target: Square;
}

function catchSwing(c: Context, { self, end, target }: Run): number {
  const receiver = c.board.theirs.find(
    (p) =>
      standing(p) && p.gridPosition.x === target.x && p.gridPosition.y === target.y
  );
  if (!receiver) return 0;
  const state = c.board.gs.getState();
  const moved = c.board.ours.map((p) =>
    p.id === self.id ? { ...p, gridPosition: end } : p
  );
  const before = d6(catchTarget(receiver, c.board.ours, state, "pass"));
  const after = d6(catchTarget(receiver, moved, state, "pass"));
  return (before - after) * c.w.ballLoss;
}

function staysUp(c: Context, self: Player, steps: readonly OnTheBallStep[]) {
  let up = 1;
  for (const { markers } of steps) {
    if (markers === null) continue;
    const dodge = d6(requiredRoll(self.stats.AG, -markers));
    up *= skillReroll(c, { player: self, skill: SkillType.DODGE }, dodge);
  }
  return up;
}

function passRun(c: Context, pending: Reaction, target: Square): boolean | null {
  const self = ours(c, pending.playerId);
  const passer = theirs(c, activeId(c));
  if (!self || !passer) return null;
  const steps = onTheBallSteps(c.board.gs, { passer, reactor: self, target });
  const end = steps.at(-1)?.to;
  if (!end) return null;
  const up = staysUp(c, self, steps);
  return up * catchSwing(c, { self, end, target }) > (1 - up) * c.w.ownDown;
}

function slips(c: Context, pending: Reaction): boolean | null {
  const self = ours(c, pending.playerId);
  const attacker = theirs(c, pending.opponentId);
  const to = pending.square;
  if (!self || !attacker || !to) return null;
  const board = projectBoard(c.board, [{ player: self, at: to }]);
  const moved = board.ours.find((p) => p.id === self.id) ?? self;
  return (
    losesBallOrFalls(board, { attacker, defender: moved }, "relocated") <
    losesBallOrFalls(c.board, { attacker, defender: self })
  );
}

const near = (at: Square, ball: Square) => Number(distance(at, ball) === 1);

function drawCarrier(
  { board, w }: Context,
  { attacker, defender: self }: ThreatenedPlayer,
  pending: Reaction
) {
  const from = attacker.gridPosition;
  const to = self.gridPosition;
  const left = toGoal(board, to, attacker.teamId);
  if (!left) return false;
  const markers = board.ours.filter(
    (p) => p.id !== self.id && hasTackleZone(p)
  );
  const marks = (at: Square) =>
    markers.reduce((count, p) => count + near(at, p.gridPosition), 0);
  const retreat = left - toGoal(board, from, attacker.teamId);
  const stillMarking =
    pending.afterPush === "standing" && hasTackleZone(self)
      ? 1 - blockFaces(board, {
          attacker,
          defender: self,
          blitz: board.gs.getState().activePlayer?.action === "blitz",
        }).push.knockdown
      : 0;
  const added = marks(to) + stillMarking - marks(from);
  return added * w.markCarrier + retreat * w.advance > 0;
}

function taunts(c: Context, pending: Reaction): boolean | null {
  const self = ours(c, pending.playerId);
  const attacker = theirs(c, pending.opponentId ?? activeId(c));
  if (!self || !attacker) return null;
  if (carriedBy(c.board, attacker))
    return drawCarrier(c, { attacker, defender: self }, pending);
  return drawBlocker(c, self, attacker);
}

function drawBlocker({ board, w }: Context, self: Player, attacker: Player) {
  const from = attacker.gridPosition;
  const to = self.gridPosition;
  let gain = 0;
  for (const ball of board.balls) {
    if (
      ball.kind === "none" ||
      (ball.kind === "carried" && ball.carrier.id === self.id)
    )
      continue;
    const weight =
      ball.kind === "carried" && ball.carrier.teamId === attacker.teamId
        ? w.cageBreak
        : w.carrierMarked;
    gain += (near(from, ball.at) - near(to, ball.at)) * weight;
  }
  return gain > 0;
}

function onTheBall(c: Context, pending: Reaction) {
  return pending.square
    ? passRun(c, pending, pending.square)
    : kickoffRun(c, pending);
}

export function reactionAnswer(c: Context, pending: Reaction): boolean | null {
  switch (pending.skill) {
    case SkillType.TAUNT:
      return taunts(c, pending);
    case SkillType.SHADOWING:
      return shadows(c, pending);
    case SkillType.PILE_DRIVER:
      return pileDrives(c, pending);
    case SkillType.DUMP_OFF:
      return dumpsOff(c, pending);
    case SkillType.HIT_AND_RUN:
      return hitsAndRuns(c, pending);
    case SkillType.TRICKSTER:
      return slips(c, pending);
    case SkillType.ON_THE_BALL:
      return onTheBall(c, pending);
    case SkillType.BULLSEYE:
      return pending.scatter ? rerollsScatter(pending.scatter) : null;
    default:
      return null;
  }
}

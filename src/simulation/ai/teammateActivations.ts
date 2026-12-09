import { type FieldPlayer as Player } from "./board";

import { SkillType, hasSkill } from "../../types/Skills";
import { PassController } from "../../game/controllers/PassController";
import { weatherEffects } from "../../game/rules/weather";
import { isOnPitch } from "../../game/rules/pitchSquares";
import { activeLayout } from "../../game/variants/activeMatch";
import {
  SWOOP_FACINGS,
  SWOOP_FACING_INDEX,
  type SwoopFacing,
  type TeamMateMode,
  failsLandingOutright,
  isRightStuffEligible,
  isThrowableMate,
  shortThrowAims,
  teamMateModes,
} from "../../game/rules/throwTeammate";
import { DIRS, templateOffset } from "../../game/operations/throwInTemplate";
import {
  type Board,
  pitchHeight,
  type Square,
  pitchWidth,
  carrierOf,
  distance,
  firstBall,
  key,
  looseBallKey,
  mapBalls,
  neighbours,
  onPitch,
  projectBoard,
  standing,
  toGoal,
} from "./board";
import {
  type RollTarget,
  d6,
  fallCasualtyChance,
  knockdownCasualty,
} from "./chance";
import { teamShare } from "./threatTargets";
import { type Route, movesLeft, routesFor, withTeamReroll } from "./routes";
import { blockFrom, struckValue, targetValue } from "./blockActivations";
import { memoOn, serialOf } from "./boardMemo";
import { type Context, gamble, threats, tierFor } from "./activationContext";
import type { Activation } from "./activations";
import { type AccuracyRoll, fumbles } from "../../game/rules/rollTargets";
import {
  finalBallLoss,
  injuryRiskValue,
  nextTurnReach,
  playerWorth,
  scoringValue,
} from "./latePlans";

const THROW_REACH = 6;
const SWOOP_REACH = 3;
const THROWER_SQUARES = 1;
const AIM_SHORTLIST = 4;

export const throwReach = (mate: Player): number =>
  THROW_REACH + (hasSkill(mate.skills, SkillType.SWOOP) ? SWOOP_REACH : 0);

const canThrowTeammates = (p: Player) => teamMateModes(p).length > 0;

export function throwersFor(board: Board, carrier: Player): Player[] {
  return board.ours.filter(
    (p) => p.id !== carrier.id && standing(p) && canThrowTeammates(p)
  );
}

const launchTurn = (board: Board) => board.turnsLeft <= 1;

export function launchReady(c: Context, carrier: Player, at: Square): number {
  const { board, w } = c;
  if (!isRightStuffEligible(carrier) || !launchTurn(board)) return 0;
  const goal = toGoal(board, at);
  const reach = throwReach(carrier);
  const ready = throwersFor(board, carrier).some(
    (t) =>
      distance(t.gridPosition, at) === 1 &&
      (board.turnsLeft === 0
        ? c.available.has(t.id) && goal <= reach
        : goal <= reach + nextTurnReach(carrier))
  );
  return ready ? w.launch : 0;
}

export const DIRECTIONS = [
  [-1, -1],
  [0, -1],
  [1, -1],
  [-1, 0],
  [1, 0],
  [-1, 1],
  [0, 1],
  [1, 1],
] as const;

const clamp = (s: Square): Square => ({
  x: Math.max(0, Math.min(pitchWidth() - 1, s.x)),
  y: Math.max(0, Math.min(pitchHeight() - 1, s.y)),
});

const CROWD = -1;

type Leaving = (at: Square) => number;

interface Scattering {
  inside: (s: Square) => boolean;
  layout: () => string;
  leaving: Leaving;
  scatters?: number;
}

function scatterer({ inside, layout, leaving, scatters = 3 }: Scattering) {
  const cache = new Map<string, ReadonlyMap<number, number>>();
  return (aim: Square): ReadonlyMap<number, number> => {
    const cacheKey = `${layout()}:${String(key(aim))}`;
    const known = cache.get(cacheKey);
    if (known) return known;
    const out = new Map<number, number>();
    const visit = (at: Square, rolls: number, p: number) => {
      if (rolls === scatters || !inside(at)) {
        const k = inside(at) ? key(at) : leaving(at);
        out.set(k, (out.get(k) ?? 0) + p);
        return;
      }
      for (const [dx, dy] of DIRECTIONS)
        visit({ x: at.x + dx, y: at.y + dy }, rolls + 1, p / 8);
    };
    visit(aim, 0, 1);
    cache.set(cacheKey, out);
    return out;
  };
}

const pitchLayout = () => `${String(pitchWidth())}x${String(pitchHeight())}`;

const scatterFrom = scatterer({
  inside: onPitch,
  layout: pitchLayout,
  leaving: () => CROWD,
});

const bullseyeScatterFrom = scatterer({
  inside: onPitch,
  layout: pitchLayout,
  leaving: () => CROWD,
  scatters: 2,
});

export const bombScatter = scatterer({
  inside: isOnPitch,
  layout: () => activeLayout().venue,
  leaving: (at) => key(clamp(at)),
});

const swoopCache = new Map<string, ReadonlyMap<number, number>>();
function swoopFrom(aim: Square, facing: SwoopFacing): ReadonlyMap<number, number> {
  const cacheKey = `${String(pitchWidth())}x${String(pitchHeight())}:${String(key(aim))}:${facing}`;
  const known = swoopCache.get(cacheKey);
  if (known) return known;
  const out = new Map<number, number>();
  for (let roll = 1; roll <= 6; roll++) {
    const dir = DIRS[(SWOOP_FACING_INDEX[facing] + templateOffset(roll) + 8) % 8];
    for (let far = 1; dir && far <= 6; far++) {
      const at = { x: aim.x + dir.x * far, y: aim.y + dir.y * far };
      const k = onPitch(at) ? key(at) : CROWD;
      out.set(k, (out.get(k) ?? 0) + 1 / 36);
    }
  }
  swoopCache.set(cacheKey, out);
  return out;
}

interface ThrowOdds {
  superb: number;
  subpar: number;

  fumble: number;

  eaten: number;

  needed: number;

  kick: boolean;
}

interface Launch {
  thrower: Player;
  aim: Square;
  mode: TeamMateMode;
  swoop?: SwoopFacing;
  route: Route | null;
  near: boolean;
}

function throwOdds(board: Board, { thrower, aim, mode }: Launch): ThrowOdds {
  const from = thrower.gridPosition;
  const kick = mode === "kick";
  const modifier =
    -(PassController.rangeValue(from, aim) ?? 3) -
    board.marks.getUint8(key(from)) +
    weatherEffects(board.weather).passingAbility +
    (hasSkill(thrower.skills, SkillType.STRONG_ARM) ? 1 : 0);
  const PA = thrower.stats.PA;
  const [superb, fumble] = accuracyCounts(PA, modifier, "throw");
  const hungry = hasSkill(thrower.skills, SkillType.ALWAYS_HUNGRY) ? 1 / 6 : 0;
  const thrown = 1 - hungry;
  return {
    superb: (thrown * superb) / 6,
    subpar: (thrown * (6 - superb - fumble)) / 6,
    fumble: (thrown * fumble) / 6 + (hungry * 5) / 6,
    eaten: hungry / 6,
    needed: Math.max(2, Math.min(6, PA - modifier)),
    kick,
  };
}

interface LandedBoardArgs {
  board: Board;
  mate: Player;
  at: Square;
  carrying: boolean;
}

export function landedBoard({ board, mate, at, carrying }: LandedBoardArgs): {
  after: Board;
  landed: Player;
} {
  const landed: Player = { ...mate, gridPosition: at };
  const occupant = [...board.occupant];
  occupant[key(mate.gridPosition)] = undefined;
  occupant[key(at)] = landed;
  const swap = (p: Player) => (p.id === mate.id ? landed : p);
  const balls = mapBalls(board, (ball) => {
    if (ball.kind !== "carried" || ball.carrier.id !== mate.id) return ball;
    return carrying
      ? { id: ball.id, kind: "carried", at, carrier: landed }
      : { id: ball.id, kind: "loose", at };
  });
  return {
    landed,
    after: {
      ...board,
      occupant,
      ours: board.ours.map((element) => swap(element)),
      everyone: board.everyone.map((element) => swap(element)),
      balls,
    },
  };
}

function carrierStanding(c: Context, at: Square): number {
  const { board, w } = c;
  const progress =
    board.turnsLeft === 0 || c.goal === "protect" ? 0 : w.advance * c.urgency;
  return (
    -toGoal(board, at) * progress -
    board.marks.getUint8(key(at)) * w.carrierMarked -
    threats(board, at) * w.carrierThreat
  );
}

const SKETCHED_RUN = 0.5;

function carrierSketch(c: Context, mate: Player, at: Square): number {
  const { board, w } = c;
  const goal = toGoal(board, at);
  if (goal === 0) return w.touchdown;
  const stand = carrierStanding(c, at) - carrierStanding(c, mate.gridPosition);
  const runs = c.available.has(mate.id) && goal <= mate.stats.MA + 2;
  return runs ? Math.max(stand, w.touchdown * SKETCHED_RUN) : stand;
}

function carrierLanding(c: Context, mate: Player, at: Square): number {
  const { board, w } = c;
  if (toGoal(board, at) === 0) return w.touchdown;

  const stand = carrierStanding(c, at) - carrierStanding(c, mate.gridPosition);
  if (!c.available.has(mate.id)) return stand;
  const [normal, rushes] = movesLeft(board, mate);
  if (toGoal(board, at) > normal + rushes) return stand;
  const { after, landed } = landedBoard({
    board: board,
    mate: mate,
    at: at,
    carrying: true,
  });
  const routes = landedRoutes(
    board,
    `${String(serialOf(mate))}|${String(key(at))}|${String(c.teamReroll)}`,
    () => {
      const plain = routesFor({ board: after, player: landed });
      return c.teamReroll
        ? withTeamReroll(plain, landed, (skill) =>
            board.gs.getRerollArbiter().skillRerollAvailable(landed, skill)
          )
        : plain;
    }
  );
  let run = -Infinity;
  for (const route of routes.values())
    if (toGoal(board, route.to) === 0)
      run = Math.max(
        run,
        scoringValue({
          c: { ...c, board: after },
          chance: route.chance,
          player: landed,
          ballLoss: w.ballLoss,
        })
      );
  return Math.max(stand, run);
}

interface LooseBallLandingArgs {
  c: Context;
  mate: Player;
  at: Square;
  ball: Square;
}

function looseBallLanding({ c, mate, at, ball }: LooseBallLandingArgs) {
  if (!c.available.has(mate.id)) return 0;
  const { after, landed } = landedBoard({
    board: c.board,
    mate: mate,
    at: at,
    carrying: false,
  });
  const there =
    routesFor({ board: after, player: landed }).get(key(ball))?.chance ?? 0;
  const here = c.plainRoutes(mate).get(key(ball))?.chance ?? 0;
  return Math.max(0, there - here) * c.w.pickup;
}

interface ReceiverLandingArgs {
  c: Context;
  mate: Player;
  at: Square;
  carrier: Player;
}

function receiverLanding({
  c,
  mate,
  at,
  carrier,
}: ReceiverLandingArgs): number {
  const { board, w } = c;
  if (!c.available.get(carrier.id)?.has("pass")) return 0;
  if (toGoal(board, at) !== 0 || toGoal(board, mate.gridPosition) === 0)
    return 0;
  const range = PassController.rangeValue(carrier.gridPosition, at);
  return board.marks.getUint8(key(at)) === 0 && range !== null && range <= 2
    ? w.touchdown * 0.4
    : 0;
}

const landedRoutes = memoOn<ReturnType<typeof routesFor>>();
const supportWorth = memoOn<number>();

const supportLanding = (c: Context, mate: Player, at: Square): number =>
  supportWorth(
    c.board,
    `${String(serialOf(mate))}|${String(key(at))}|${String(serialOf(c.available))}|${String(serialOf(c.w))}`,
    () => landingSupport(c, mate, at)
  );

function landingSupport(c: Context, mate: Player, at: Square): number {
  const { board, w } = c;
  const ball = firstBall(board);
  if (ball.kind === "loose")
    return looseBallLanding({ c: c, mate: mate, at: at, ball: ball.at });
  const carrier = carrierOf(board);
  if (!carrier) return 0;
  if (carrier.teamId === board.us)
    return receiverLanding({ c: c, mate: mate, at: at, carrier: carrier });
  const marks = (s: Square) => distance(carrier.gridPosition, s) === 1;
  if (!marks(at) || marks(mate.gridPosition)) return 0;
  return Math.max(w.markCarrier, landedBlitz({ c, mate, at, carrier }));
}

function landedBlitz({ c, mate, at, carrier }: ReceiverLandingArgs): number {
  if (!c.available.get(mate.id)?.has("blitz")) return 0;
  const { after, landed } = landedBoard({
    board: c.board,
    mate,
    at,
    carrying: false,
  });
  const hit = blockFrom({
    c: { ...c, board: after },
    attacker: landed,
    target: carrier,
    from: at,
    blitz: true,
  });
  return gamble(c, 1 - hit.attackerDown, hit.knockdown * targetValue(c, landed, carrier));
}

interface Descent {
  at: Square | "crowd" | null;
  p: number;
  superb: boolean;
}

interface ComingDownArgs {
  aim: Square;
  from: Square;
  odds: ThrowOdds;
  bullseye: boolean;
  swoop: SwoopFacing | undefined;
  near: boolean;
}

const nearCache = new Map<string, ReadonlyMap<number, number>>();
function nearFrom(aim: Square): ReadonlyMap<number, number> {
  const cacheKey = `${String(pitchWidth())}x${String(pitchHeight())}:${String(key(aim))}`;
  const known = nearCache.get(cacheKey);
  if (known) return known;
  const out = new Map<number, number>([[key(aim), 1 / 2]]);
  for (const [dx, dy] of DIRECTIONS) {
    const at = { x: aim.x + dx, y: aim.y + dy };
    const k = onPitch(at) ? key(at) : CROWD;
    out.set(k, (out.get(k) ?? 0) + 1 / 16);
  }
  nearCache.set(cacheKey, out);
  return out;
}

function spreadOf(
  { aim, swoop, near, bullseye }: ComingDownArgs,
  superb: boolean
): ReadonlyMap<number, number> {
  if (swoop) return swoopFrom(aim, swoop);
  if (near) return nearFrom(aim);
  return superb && bullseye ? bullseyeScatterFrom(aim) : scatterFrom(aim);
}

export const cellAt = (cell: number) => ({
  x: cell % pitchWidth(),
  y: Math.floor(cell / pitchWidth()),
});

function comingDown(args: ComingDownArgs): Descent[] {
  const { from, odds } = args;
  const out = fumbledLandings(from, odds);
  for (const [superb, p] of [
    [true, odds.superb],
    [false, odds.subpar],
  ] as const) {
    for (const [cell, q] of spreadOf(args, superb))
      out.push({ at: cell === CROWD ? "crowd" : cellAt(cell), p: p * q, superb });
  }
  return out.filter((d) => d.p > 0);
}

const DESCENT_CACHE_LIMIT = 50_000;
const descentCache = new Map<string, Descent[]>();

function descentsFor({ thrower, aim, swoop, near }: Launch, odds: ThrowOdds): Descent[] {
  const bullseye = hasSkill(thrower.skills, SkillType.BULLSEYE);
  const cacheKey = [
    pitchWidth(),
    pitchHeight(),
    key(thrower.gridPosition),
    key(aim),
    swoop ?? "",
    near,
    bullseye,
    odds.superb,
    odds.subpar,
    odds.fumble,
    odds.kick,
  ].join("|");
  const known = descentCache.get(cacheKey);
  if (known) return known;
  if (descentCache.size >= DESCENT_CACHE_LIMIT) descentCache.clear();
  const made = comingDown({
    aim,
    from: thrower.gridPosition,
    odds,
    bullseye,
    swoop,
    near,
  });
  descentCache.set(cacheKey, made);
  return made;
}

interface ThrowAtArgs {
  c: Context;
  launch: Launch;
  mate: Player;
  landing: (at: Square) => number;
}

function throwAt({ c, launch, mate, landing }: ThrowAtArgs): Activation {
  const { board, w } = c;
  const { thrower, aim, mode, route } = launch;
  const carrying = carrierOf(board)?.id === mate.id;
  const odds = throwOdds(board, launch);
  const hurt = downedCost(c, mate, carrying);

  const last = board.turnsLeft === 0;
  const turnover = last ? 0 : c.turnover;
  const dropped = (at: Square) =>
    carrying
      ? turnover + (last ? finalBallLoss(c, at, w.ballLoss) : w.ballLoss)
      : 0;

  const comesDown = (at: Square, superb: boolean): [number, number] => {
    const occupant = board.occupant[key(at)];
    if (occupant && occupant.id !== mate.id) {
      const own = occupant.teamId === board.us && !carrying ? turnover : 0;
      return [0, crashWorth(c, mate, occupant) - own - hurt - dropped(at)];
    }
    const needed =
      mate.stats.AG + (superb ? 0 : 1) + board.marks.getUint8(key(at));
    const lands = failsLandingOutright(mate) ? 0 : d6(needed);
    return [lands, lands * landing(at) - (1 - lands) * (hurt + dropped(at))];
  };
  const from = thrower.gridPosition;
  let value = -odds.eaten * (hurt * 5 + dropped(from));
  let good = 0;
  const descents = descentsFor(launch, odds);
  const offPitch = (crowd: boolean): [number, number] => [
    0,
    -(hurt * 2 + (carrying ? dropped(from) : Number(crowd) * turnover)),
  ];
  for (const { at, p, superb } of descents) {
    const [lands, worth] =
      at === null || at === "crowd"
        ? offPitch(at === "crowd")
        : comesDown(at, superb);
    value += p * worth;
    if (worth > 0) good += p * lands;
  }
  const rolls: RollTarget[] = [
    { kind: "throw", target: odds.needed },
    { kind: "landing", target: mate.stats.AG + board.marks.getUint8(key(aim)) },
  ];
  return {
    player: thrower,
    action: "throwTeamMate",
    intent: {
      kind: "throw-teammate",
      mate,
      aim,
      carrying,
      mode,
      ...(launch.swoop && { swoop: launch.swoop }),
      route,
    },
    tier: tierFor(good, carrying ? w.safeScore : w.safeMove, "handoff"),
    value,
    rolls,
  };
}

export const throwable = (thrower: Player, mate: Player) =>
  isThrowableMate(thrower, mate) &&
  (standing(mate) || hasSkill(mate.skills, SkillType.LETHAL_FLIGHT));

type Landing = (at: Square) => number;

export function landingFor(c: Context, mate: Player): Landing {
  const carrying = carrierOf(c.board)?.id === mate.id;
  const worth = new Map<number, number>();
  return (at: Square) => {
    let value = worth.get(key(at));
    if (value === undefined) {
      value = carrying
        ? carrierLanding(c, mate, at)
        : supportLanding(c, mate, at);
      worth.set(key(at), value);
    }
    return value;
  };
}

interface BestThrowArgs {
  c: Context;
  thrower: Player;
  mate: Player;
  landing: Landing;
  route?: Route;
}

export function bestLaunch({
  c,
  thrower,
  mate,
  landing,
  route,
}: BestThrowArgs): Activation | null {
  const { board } = c;
  const carrying = carrierOf(board)?.id === mate.id;

  const ahead = (aim: Square) =>
    !carrying || toGoal(board, aim) < toGoal(board, mate.gridPosition);
  const facings = hasSkill(mate.skills, SkillType.SWOOP)
    ? [undefined, ...SWOOP_FACINGS]
    : [undefined];
  const rough = teamMateModes(thrower).flatMap((mode) =>
    shortThrowAims(thrower.gridPosition)
      .filter((aim) => ahead(aim))
      .flatMap((aim) =>
        facings.map(
          (swoop): Launch => ({
            thrower,
            aim,
            mode,
            ...(swoop && { swoop }),
            route: route ?? null,
            near: swoop === undefined,
          })
        )
      )
  );
  const price = (launch: Launch) => throwAt({ c, launch, mate, landing });
  const sketch = carrying
    ? (at: Square) => carrierSketch(c, mate, at)
    : landing;
  const shortlist = rough
    .map((launch) => ({
      launch,
      value: throwAt({ c, launch, mate, landing: sketch }).value,
    }))
    .sort((a, b) => b.value - a.value)
    .slice(0, AIM_SHORTLIST);
  let best: Activation | null = null;
  for (const { launch } of shortlist) {
    const plan = price({ ...launch, near: false });
    if (!best || plan.value > best.value) best = plan;
  }
  return best;
}

function throwerSquares(c: Context, thrower: Player, mate: Player): Route[] {
  const { board } = c;
  const routes = c.routes(thrower);
  const loose = looseBallKey(board);
  const marked = (r: Route) => board.marks.getUint8(key(r.to));
  return neighbours(mate.gridPosition)
    .flatMap((at) => {
      const route = routes.get(key(at));
      return route && route.path.length > 0 && key(at) !== loose ? [route] : [];
    })
    .sort(
      (a, b) =>
        b.chance - a.chance ||
        marked(a) - marked(b) ||
        toGoal(board, a.to) - toGoal(board, b.to)
    )
    .slice(0, THROWER_SQUARES);
}

function movedThrow(
  c: Context,
  { thrower, mate, landing, route }: Omit<Required<BestThrowArgs>, "c">
): Activation | null {
  const moved = { ...thrower, gridPosition: route.to };
  const board = projectBoard(c.board, [{ player: thrower, at: route.to }]);
  const plan = bestLaunch({ c: { ...c, board }, thrower: moved, mate, landing, route });
  if (!plan) return null;
  return {
    ...plan,
    player: thrower,
    tier: route.chance >= c.w.safeMove ? plan.tier : "risky",
    value: gamble(c, route.chance, plan.value),
    rolls: [...route.rolls, ...plan.rolls],
  };
}

export function throwTeammateActivations(
  c: Context,
  thrower: Player
): Activation[] {
  if (!standing(thrower)) return [];
  return c.board.ours
    .filter((mate) => throwable(thrower, mate))
    .flatMap((mate) => launchesOf(c, thrower, mate));
}

function launchesOf(c: Context, thrower: Player, mate: Player): Activation[] {
  const landing = landingFor(c, mate);
  const near = distance(mate.gridPosition, thrower.gridPosition) === 1;
  const here = near ? bestLaunch({ c, thrower, mate, landing }) : null;
  const carrying = carrierOf(c.board)?.id === mate.id;
  const squares = carrying ? throwerSquares(c, thrower, mate) : [];
  const moved = squares.map((route) =>
    movedThrow(c, { thrower, mate, landing, route })
  );
  return [here, ...moved].filter((plan): plan is Activation => plan !== null);
}

const downedCosts = memoOn<number>();

const downedCost = (c: Context, mate: Player, carrying: boolean): number =>
  downedCosts(
    c.board,
    `${String(serialOf(mate))}|${String(carrying)}|${String(c.casualty)}|${String(serialOf(c.w))}`,
    () => downedCostOf(c, mate, carrying)
  );

function downedCostOf(c: Context, mate: Player, carrying: boolean): number {
  const scorer = teamShare(c.board.ours, mate).scorer;
  const role = carrying ? 0 : c.w.scorerDown * scorer;
  return (
    injuryRiskValue(c, mate) +
    role +
    fallCasualtyChance(mate) * (c.casualty + c.w.scorerOut * scorer)
  );
}

const lethalFlight = (mate: Player, victim: Player): boolean =>
  hasSkill(mate.skills, SkillType.LETHAL_FLIGHT) &&
  hasSkill(mate.skills, SkillType.RIGHT_STUFF) &&
  victim.teamId !== mate.teamId;

const crashes = memoOn<number>();

const crashWorth = (c: Context, mate: Player, victim: Player): number =>
  crashes(
    c.board,
    `${String(serialOf(c.w))}|${String(lethalFlight(mate, victim))}|${String(serialOf(victim))}`,
    () =>
      struckValue(
        c,
        victim,
        knockdownCasualty(victim, {
          claws: false,
          blow: lethalFlight(mate, victim) ? 1 : 0,
        })
      ) + targetWorth(c, victim)
  );

function targetWorth(c: Context, victim: Player): number {
  const struck =
    victim.teamId !== c.board.us &&
    standing(victim) &&
    carrierOf(c.board)?.id !== victim.id;
  return struck ? c.w.knockdown * (playerWorth(c, victim) - 1) : 0;
}

export function accuracyCounts(
  PA: number,
  modifier: number,
  kind: AccuracyRoll
): [number, number] {
  let superb = 0;
  let fumble = 0;
  for (let roll = 1; roll <= 6; roll++) {
    if (fumbles(roll, modifier, kind)) fumble++;
    else if (roll === 6 || Math.min(6, roll + modifier) >= PA) superb++;
  }
  return [superb, fumble];
}

function fumbledLandings(from: Square, odds: ThrowOdds): Descent[] {
  if (odds.kick) return [{ at: null, p: odds.fumble, superb: false }];
  return DIRECTIONS.map(([dx, dy]) => {
    const at = { x: from.x + dx, y: from.y + dy };
    return { at: onPitch(at) ? at : "crowd", p: odds.fumble / 8, superb: false };
  });
}

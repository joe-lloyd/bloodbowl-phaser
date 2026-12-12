import { RosterName } from "../../types/Team";
import { type MatchType, isGameType } from "../../game/variants/gameTypes";

export const DEFAULT_WEIGHTS = {
  touchdown: 100,

  safeScore: 0.7,

  safeMove: 0.92,

  sureBlock: 0.8,

  pickupMin: 0.33,
  pickup: 49.61,

  advance: 8.402,

  carrierMarked: 32.05,

  cageWalk: 1,

  carrierThreat: 4.037,

  sideline: 29.88,

  wallSide: 9.941,

  cageCorner: 3.856,
  cageKeep: 17.77,

  carrierPace: 4.133,

  receiver: 6.169,

  deep: 21.14,

  deepCrowd: 2.018,

  launch: 10.01,

  park: 8.967,

  setPiece: 10,

  flank: 0,

  sideways: 3.002,

  markCarrier: 18.69,

  assist: 8.086,

  screen: 9.224,

  chase: 10.94,
  knockdown: 17.63,
  carrierKnockdown: 78.87,

  stopScore: 0.5733,

  casualtyHit: 52.52,

  cageBreak: 21.78,

  targetStrength: 1.101,

  scorerDown: 40.26,
  scorerOut: 50.1,
  scorerNearBall: 0.4771,

  stopperDown: 12.01,

  freeCarrier: 12.36,

  lane: 0,

  turnoverBase: 13.31,
  turnoverPerPlayer: 6,

  turnoverRerolls: 0,

  turnoverCarrier: 0,

  turnoverMarker: 15.99,

  turnoverBehind: 0,

  keptBack: 2.245,

  ballLoss: 60.93,

  sentOff: 39.77,

  foulKnockOut: 12.04,

  ownDown: 14.11,

  lossClock: 1.057,

  spareLoss: 0.147,

  hitClock: 0,

  lateProgress: 0.05,

  seasonInjury: 3,

  hurtRate: 0.04,

  sendOffRate: 0.0005,

  potionBoost: 0.25,

  turnoverRate: 0.28,

  carrierThreatRate: 0.05,

  endInContact: 3.118,

  standUp: 3.984,

  kickDepth: 6,

  kickWide: 0,

  lastTurnover: 0.25,

  lastSetup: 0.5002,
} as const satisfies Record<string, number>;

export type Weights = { readonly [K in keyof typeof DEFAULT_WEIGHTS]: number };

export type RosterWeights = Partial<Record<RosterName, Partial<Weights>>>;

export type GameTypeWeights = Partial<Record<MatchType, Partial<Weights>>>;

export const GAME_TYPE_WEIGHTS: GameTypeWeights = {
  "street-bowl": {
    safeScore: 0.657,
    safeMove: 0.904,
    sureBlock: 0.83,
    pickupMin: 0.376,
    pickup: 60.52,
    advance: 10.26,
    carrierMarked: 39.1,
    cageWalk: 0.819,
    carrierThreat: 4.925,
    sideline: 24.5,
    wallSide: 8.142,
    cageCorner: 3.162,
    cageKeep: 21.68,
    carrierPace: 5.042,
    receiver: 7.526,
    deep: 17.34,
    deepCrowd: 2.462,
    launch: 8.2,
    park: 7.342,
    setPiece: 12.21,
    sideways: 3.663,
    markCarrier: 15.3,
    assist: 6.621,
    screen: 7.554,
    chase: 13.33,
    knockdown: 21.44,
    carrierKnockdown: 96.33,
    stopScore: 0.6994,
    casualtyHit: 64.07,
    cageBreak: 26.57,
    targetStrength: 1.343,
    scorerDown: 33.01,
    scorerOut: 61.12,
    scorerNearBall: 0.5821,
    stopperDown: 14.61,
    freeCarrier: 10.13,
    turnoverBase: 10.9,
    turnoverPerPlayer: 4.91,
    turnoverMarker: 19.48,
    keptBack: 1.841,
    ballLoss: 74.33,
    sentOff: 32.61,
    foulKnockOut: 9.865,
    ownDown: 11.56,
    lossClock: 0.8658,
    spareLoss: 0.1205,
    lateProgress: 0.041,
    seasonInjury: 3.66,
    hurtRate: 0.0328,
    sendOffRate: 0.00041,
    potionBoost: 0.205,
    turnoverRate: 0.229,
    carrierThreatRate: 0.061,
    endInContact: 2.557,
    standUp: 3.267,
    kickDepth: 4.91,
    lastTurnover: 0.305,
    lastSetup: 0.4102,
  },
};

export const ROSTER_WEIGHTS: RosterWeights = {};

const ROSTERS = new Set<string>(Object.values(RosterName));

function object(raw: unknown, where: string): Record<string, unknown> {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw))
    throw new Error(`${where} must be a JSON object`);
  return Object.fromEntries(Object.entries(raw));
}

function overrides(raw: unknown, where: string): Partial<Weights> {
  const out: Record<string, number> = {};
  const entries = Object.entries(object(raw, where));
  for (const [name, value] of entries) {
    if (!(name in DEFAULT_WEIGHTS)) throw new Error(`unknown weight "${name}"`);
    if (typeof value !== "number" || !Number.isFinite(value))
      throw new TypeError(`weight "${name}" must be a finite number`);
    out[name] = value;
  }
  return out;
}

export function parseWeights(raw: unknown): Weights {
  return { ...DEFAULT_WEIGHTS, ...overrides(raw, "weights") };
}

const ENTRY_NAMES = { rosters: "roster", gameTypes: "game type" } as const;

function keyedOverrides(
  raw: unknown,
  where: keyof typeof ENTRY_NAMES,
  known: (key: string) => boolean
): Record<string, Partial<Weights>> {
  return Object.fromEntries(
    Object.entries(object(raw, where)).map(([key, value]) => {
      if (!known(key))
        throw new Error(`unknown ${ENTRY_NAMES[where]} "${key}"`);
      return [key, overrides(value, key)];
    })
  );
}

export function parseWeightFile(raw: unknown): {
  weights: Weights;
  rosters: RosterWeights;
  gameTypes: GameTypeWeights;
} {
  const { rosters, gameTypes, ...rest } = object(raw, "weights");
  return {
    weights: parseWeights(rest),
    rosters:
      rosters === undefined
        ? ROSTER_WEIGHTS
        : keyedOverrides(rosters, "rosters", (key) => ROSTERS.has(key)),
    gameTypes:
      gameTypes === undefined
        ? GAME_TYPE_WEIGHTS
        : keyedOverrides(gameTypes, "gameTypes", isGameType),
  };
}

export function weightBounds(name: keyof Weights): [number, number] {
  const value = DEFAULT_WEIGHTS[name];
  const fixed: Partial<Record<keyof Weights, [number, number]>> = {
    safeScore: [0.2, 0.99],
    safeMove: [0.2, 0.99],
    sureBlock: [0.2, 0.99],
    pickupMin: [0.2, 0.99],
    kickDepth: [2, 6],
    kickWide: [0, 1],
    lossClock: [0, 1],
    spareLoss: [0, 0.5],
    hitClock: [0, 1],
    targetStrength: [0, 4],
    turnoverRerolls: [0, 24],
    turnoverCarrier: [0, 24],
    turnoverMarker: [0, 48],
    turnoverBehind: [0, 24],
    keptBack: [0, 12],
    stopScore: [0, 2],
    touchdown: [value, value],
  };
  return fixed[name] ?? [value / 4, value * 4];
}

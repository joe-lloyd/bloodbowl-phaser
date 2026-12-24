import { RosterName } from "../../types/Team";
import { type MatchType, isGameType } from "../../game/variants/gameTypes";

export const DEFAULT_WEIGHTS = {
  touchdown: 100,

  safeScore: 0.7,

  safeMove: 0.92,

  sureBlock: 0.8,

  pickupMin: 0.33,
  pickup: 45,

  advance: 8,

  carrierMarked: 30,

  cageWalk: 1,

  carrierThreat: 4,

  sideline: 30,

  wallSide: 10,

  cageCorner: 4,
  cageKeep: 20,

  carrierPace: 4,

  receiver: 6,

  deep: 20,

  deepCrowd: 2,

  launch: 10,

  park: 8,

  setPiece: 10,

  flank: 0,

  sideways: 3,

  markCarrier: 16,

  assist: 8,

  screen: 9,

  chase: 11,
  knockdown: 12,
  carrierKnockdown: 75,

  stopScore: 0.5,

  casualtyHit: 40,

  cageBreak: 20,

  targetStrength: 1,

  scorerDown: 40,
  scorerOut: 50,
  scorerNearBall: 0.5,

  stopperDown: 12,

  freeCarrier: 12,

  lane: 0,

  turnoverBase: 12,
  turnoverPerPlayer: 6,

  turnoverRerolls: 0,

  turnoverCarrier: 0,

  turnoverMarker: 16,

  turnoverBehind: 0,

  keptBack: 2,

  ballLoss: 60,

  sentOff: 40,

  foulKnockOut: 12,

  ownDown: 12,

  lossClock: 1,

  spareLoss: 0.15,

  hitClock: 0,

  lateProgress: 0.05,

  seasonInjury: 3,

  hurtRate: 0.04,

  sendOffRate: 0.0005,

  potionBoost: 0.25,

  turnoverRate: 0.28,

  carrierThreatRate: 0.05,

  endInContact: 3,

  standUp: 4,

  kickDepth: 6,

  kickWide: 0,

  lastTurnover: 0.25,

  lastSetup: 0.5,
} as const satisfies Record<string, number>;

export type Weights = { readonly [K in keyof typeof DEFAULT_WEIGHTS]: number };

export type RosterWeights = Partial<Record<RosterName, Partial<Weights>>>;

export type GameTypeWeights = Partial<Record<MatchType, Partial<Weights>>>;

export const GAME_TYPE_WEIGHTS: GameTypeWeights = {
  sevens: {
    safeScore: 0.692,
    safeMove: 0.919,
    sureBlock: 0.83,
    pickupMin: 0.376,
    pickup: 55,
    advance: 8.22,
    carrierMarked: 24.6,
    cageWalk: 1.16,
    carrierThreat: 4.38,
    sideline: 36.6,
    wallSide: 12.2,
    cageCorner: 3.27,
    cageKeep: 23.6,
    carrierPace: 3.27,
    receiver: 4.91,
    deep: 24.4,
    deepCrowd: 1.64,
    launch: 8.19,
    park: 7.12,
    setPiece: 8.75,
    sideways: 3.66,
    markCarrier: 19.5,
    assist: 7.03,
    screen: 11,
    chase: 9.01,
    knockdown: 9.82,
    carrierKnockdown: 91.6,
    stopScore: 0.611,
    casualtyHit: 45.3,
    cageBreak: 19.2,
    targetStrength: 0.819,
    scorerDown: 32.7,
    scorerOut: 40.9,
    scorerNearBall: 0.409,
    stopperDown: 12.3,
    freeCarrier: 14.7,
    turnoverBase: 14.7,
    turnoverPerPlayer: 5.36,
    turnoverMarker: 15.1,
    keptBack: 2.44,
    ballLoss: 49.1,
    sentOff: 48.7,
    foulKnockOut: 9.82,
    ownDown: 9.82,
    spareLoss: 0.183,
    lateProgress: 0.0417,
    seasonInjury: 3.66,
    hurtRate: 0.0327,
    sendOffRate: 0.000611,
    potionBoost: 0.275,
    turnoverRate: 0.342,
    carrierThreatRate: 0.0409,
    endInContact: 2.46,
    standUp: 4.89,
    kickDepth: 5.31,
    lastTurnover: 0.305,
    lastSetup: 0.445,
  },
  "street-bowl": {
    safeScore: 0.611,
    sureBlock: 0.816,
    pickup: 65.2,
    advance: 11.9,
    cageWalk: 0.759,
    sideline: 25.4,
    cageCorner: 2.69,
    carrierPace: 4.99,
    receiver: 5.99,
    deep: 14,
    deepCrowd: 2.98,
    launch: 6.71,
    park: 7.96,
    setPiece: 9.99,
    markCarrier: 11.3,
    assist: 5.59,
    screen: 6.03,
    stopScore: 0.499,
    cageBreak: 29.8,
    targetStrength: 1.49,
    scorerDown: 40.1,
    scorerOut: 62.4,
    scorerNearBall: 0.745,
    stopperDown: 17.8,
    turnoverBase: 10.1,
    turnoverPerPlayer: 4.48,
    turnoverMarker: 18.6,
    ballLoss: 59.9,
    sentOff: 38.7,
    foulKnockOut: 9.85,
    ownDown: 9.28,
    lossClock: 0.671,
    spareLoss: 0.101,
    lateProgress: 0.0336,
    seasonInjury: 4.04,
    hurtRate: 0.0401,
    sendOffRate: 0.000401,
    potionBoost: 0.213,
    carrierThreatRate: 0.0556,
    endInContact: 2.01,
    standUp: 4.01,
    kickDepth: 4.02,
    lastTurnover: 0.373,
    lastSetup: 0.501,
  },
  "gutter-bowl": {
    safeScore: 0.74,
    safeMove: 0.904,
    sureBlock: 0.766,
    pickupMin: 0.376,
    pickup: 55,
    advance: 9.77,
    carrierMarked: 26.8,
    cageWalk: 0.819,
    carrierThreat: 3.3,
    sideline: 24.6,
    wallSide: 12.2,
    cageCorner: 3.27,
    cageKeep: 16.4,
    carrierPace: 4.22,
    receiver: 7.33,
    deep: 16.8,
    deepCrowd: 1.66,
    launch: 10.5,
    park: 6.55,
    setPiece: 11.6,
    sideways: 3.66,
    markCarrier: 13.1,
    assist: 6.55,
    screen: 7.37,
    chase: 10.7,
    knockdown: 14.7,
    carrierKnockdown: 91.6,
    stopScore: 0.611,
    casualtyHit: 48.9,
    cageBreak: 24.4,
    targetStrength: 1.22,
    scorerDown: 32.7,
    scorerOut: 55.7,
    scorerNearBall: 0.546,
    stopperDown: 14.7,
    freeCarrier: 9.82,
    turnoverBase: 14.7,
    turnoverPerPlayer: 7.33,
    turnoverMarker: 14.7,
    keptBack: 2.44,
    ballLoss: 73.3,
    sentOff: 32.7,
    foulKnockOut: 14.7,
    ownDown: 10.9,
    lossClock: 0.949,
    spareLoss: 0.123,
    lateProgress: 0.0409,
    seasonInjury: 3.66,
    hurtRate: 0.0489,
    sendOffRate: 0.000611,
    potionBoost: 0.264,
    turnoverRate: 0.327,
    carrierThreatRate: 0.0611,
    endInContact: 2.8,
    standUp: 4.05,
    lastTurnover: 0.276,
    lastSetup: 0.608,
  },
  "beach-bowl": {
    safeScore: 0.74,
    safeMove: 0.904,
    sureBlock: 0.783,
    pickupMin: 0.287,
    pickup: 55,
    advance: 9.77,
    carrierMarked: 24.6,
    cageWalk: 1.22,
    carrierThreat: 4.69,
    sideline: 24.6,
    wallSide: 8.19,
    cageCorner: 3.27,
    cageKeep: 16.4,
    carrierPace: 4.89,
    receiver: 5.73,
    deep: 20.9,
    deepCrowd: 2.44,
    launch: 8.19,
    park: 6.55,
    setPiece: 10.8,
    sideways: 2.65,
    markCarrier: 14.5,
    assist: 6.55,
    screen: 7.69,
    chase: 9.01,
    knockdown: 14.7,
    carrierKnockdown: 72.3,
    stopScore: 0.611,
    casualtyHit: 48.9,
    cageBreak: 16.4,
    targetStrength: 1.12,
    scorerDown: 32.7,
    scorerOut: 50.3,
    scorerNearBall: 0.544,
    stopperDown: 14.7,
    freeCarrier: 14.1,
    turnoverBase: 9.82,
    turnoverPerPlayer: 4.91,
    turnoverMarker: 19.5,
    keptBack: 2.44,
    ballLoss: 49.1,
    sentOff: 32.7,
    foulKnockOut: 9.82,
    ownDown: 9.82,
    spareLoss: 0.123,
    lateProgress: 0.0468,
    seasonInjury: 3.43,
    hurtRate: 0.0453,
    sendOffRate: 0.000611,
    potionBoost: 0.305,
    turnoverRate: 0.339,
    carrierThreatRate: 0.0409,
    endInContact: 2.87,
    standUp: 4.77,
    kickDepth: 4.99,
    lastTurnover: 0.305,
    lastSetup: 0.409,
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

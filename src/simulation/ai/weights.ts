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

const IN_MATCH = [
  "pickup",
  "advance",
  "carrierMarked",
  "cageWalk",
  "carrierThreat",
  "sideline",
  "wallSide",
  "cageCorner",
  "cageKeep",
  "carrierPace",
  "receiver",
  "deep",
  "deepCrowd",
  "launch",
  "park",
  "setPiece",
  "flank",
  "sideways",
  "markCarrier",
  "assist",
  "screen",
  "chase",
  "knockdown",
  "casualtyHit",
  "targetStrength",
  "scorerDown",
  "scorerOut",
  "stopperDown",
  "turnoverBase",
  "turnoverPerPlayer",
  "turnoverRerolls",
  "turnoverCarrier",
  "turnoverMarker",
  "turnoverBehind",
  "keptBack",
  "ballLoss",
  "sentOff",
  "foulKnockOut",
  "endInContact",
  "standUp",
  "kickDepth",
  "kickWide",
] as const satisfies readonly (keyof Weights)[];

export function forTheMatch(w: Weights, stake: number): Weights {
  if (stake === 1) return w;
  const faded: { -readonly [K in keyof Weights]: number } = { ...w };
  for (const name of IN_MATCH) faded[name] = stake * w[name];
  return faded;
}

export type RosterWeights = Partial<Record<RosterName, Partial<Weights>>>;

export type GameTypeWeights = Partial<Record<MatchType, Partial<Weights>>>;

export const GAME_TYPE_WEIGHTS: GameTypeWeights = {
  "street-bowl": {
    safeScore: 0.657,
    safeMove: 0.904,
    sureBlock: 0.83,
    pickupMin: 0.376,
    pickup: 54.9,
    advance: 9.77,
    carrierMarked: 36.6,
    cageWalk: 0.819,
    carrierThreat: 4.88,
    sideline: 24.6,
    wallSide: 8.19,
    cageCorner: 3.28,
    cageKeep: 24.4,
    carrierPace: 4.88,
    receiver: 7.32,
    deep: 16.4,
    deepCrowd: 2.44,
    launch: 8.19,
    park: 6.55,
    setPiece: 12.2,
    sideways: 3.66,
    markCarrier: 13.1,
    assist: 6.55,
    screen: 7.37,
    chase: 13.4,
    knockdown: 14.6,
    carrierKnockdown: 91.6,
    stopScore: 0.61,
    casualtyHit: 48.8,
    cageBreak: 24.4,
    targetStrength: 1.22,
    scorerDown: 32.8,
    scorerOut: 61,
    scorerNearBall: 0.61,
    stopperDown: 14.6,
    freeCarrier: 9.83,
    turnoverBase: 9.83,
    turnoverPerPlayer: 4.91,
    turnoverMarker: 19.5,
    keptBack: 1.64,
    ballLoss: 73.2,
    sentOff: 32.8,
    foulKnockOut: 9.83,
    ownDown: 9.83,
    lossClock: 0.819,
    spareLoss: 0.123,
    lateProgress: 0.041,
    seasonInjury: 3.66,
    hurtRate: 0.0328,
    sendOffRate: 0.00041,
    potionBoost: 0.205,
    turnoverRate: 0.229,
    carrierThreatRate: 0.061,
    endInContact: 2.46,
    standUp: 3.28,
    kickDepth: 4.91,
    lastTurnover: 0.305,
    lastSetup: 0.41,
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

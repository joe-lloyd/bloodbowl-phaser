import type { CoachRng } from "../rng";
import type { Activation } from "./activations";
import type { Weights } from "./weights";
import { bestBy } from "../../game/core/order";

type Lean =
  | Exclude<Activation["intent"]["kind"], "reposition">
  | `reposition:${Extract<Activation["intent"], { kind: "reposition" }>["role"]}`;

export interface PlanFeatures {
  runShare: number;
  wide: number;
  physical: number;
  ahead: boolean;
  chasing: boolean;
}

export interface GamePlan {
  name: string;

  leans: Partial<Record<Lean, number>>;

  weights?: Partial<Weights>;

  rate: (features: PlanFeatures) => number;
}

const MODE_POINTS = 50;
const BALANCED_POINTS = 25;
const FLANK_COST = 4;
const PHYSICAL_POINTS = 10;
const SCORE_POINTS = 5;

const bonus = (when: boolean) => (when ? SCORE_POINTS : 0);

export const GAME_PLANS: readonly GamePlan[] = [
  { name: "balanced", leans: {}, rate: () => BALANCED_POINTS },
  {
    name: "aerial",
    rate: (f) => MODE_POINTS * (1 - f.runShare) + bonus(f.chasing),
    leans: {
      pass: 6,
      "throw-teammate": 6,
      handoff: 3,
      "reposition:receiver": 3,
      "reposition:deep": 4,
      "reposition:throw": 4,
    },
  },
  {
    name: "flank",
    rate: (f) => MODE_POINTS * f.runShare * f.wide - FLANK_COST,

    weights: { flank: 3 },
    leans: {
      "reposition:flank": 5,
      "reposition:receiver": 2,
      handoff: 4,
      pass: 3,
    },
  },
  {
    name: "grind",
    rate: (f) => MODE_POINTS * f.runShare + bonus(f.ahead),
    leans: { "reposition:cage": 4, carrier: 2, "reposition:screen": 2 },
  },
  {
    name: "bash",
    rate: (f) => BALANCED_POINTS + PHYSICAL_POINTS * f.physical,
    leans: {
      block: 4,
      blitz: 4,
      "multiple-block": 4,
      foul: 4,
      "reposition:mark": 2,
    },
  },
];

export interface Variety {
  margin: number;
  lean: number;
}

export const STANDARD_VARIETY: Variety = { margin: 8, lean: 1 };

function lean(plan: GamePlan, a: Activation): number {
  const intent = a.intent;
  const kind: Lean =
    intent.kind === "reposition" ? `reposition:${intent.role}` : intent.kind;
  return plan.leans[kind] ?? 0;
}

interface ChoosePlanArgs<T> {
  options: readonly T[];
  plan: GamePlan;
  variety: Variety;
  rng: CoachRng;
}

export function choosePlan<T extends { activation: Activation }>({
  options,
  plan,
  variety,
  rng,
}: ChoosePlanArgs<T>): T {
  const best = Math.max(...options.map((o) => o.activation.value));

  const scoring = options.find(
    (o) => o.activation.value === best && o.activation.intent.kind === "score"
  );
  if (scoring) return scoring;
  const safe = options.some(
    (o) => o.activation.value === best && o.activation.tier !== "risky"
  );
  const scored = options
    .filter((o) => !safe || o.activation.tier !== "risky")
    .map((o) => ({
      item: o,
      score: o.activation.value + variety.lean * lean(plan, o.activation),
    }));
  return drawClose(scored, variety.margin, rng);
}

interface Scored<T> {
  item: T;
  score: number;
}

export function drawClose<T>(
  scored: readonly Scored<T>[],
  margin: number,
  rng: CoachRng
): T {
  const topEntry = bestBy(scored, (entry) => entry.score);
  if (!topEntry) throw new Error("Nothing to choose from");
  if (margin <= 0) return topEntry.item;
  const floor = topEntry.score - margin;
  const close = scored.filter((s) => s.score > floor);
  const total = close.reduce((sum, s) => sum + (s.score - floor), 0);
  let roll = rng.next() * total;
  let last = topEntry.item;
  for (const s of close) {
    last = s.item;
    roll -= s.score - floor;
    if (roll < 0) return s.item;
  }
  return last;
}

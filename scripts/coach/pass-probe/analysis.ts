import { PassController } from "../../../src/game/controllers/PassController";
import { type Context, scoreChanceOf } from "../../../src/simulation/ai/activationContext";
import { type Activation, planIdentity } from "../../../src/simulation/ai/activations";
import { passActivations } from "../../../src/simulation/ai/ballActivations";
import { type FieldPlayer, type Square, distance, key, neighbours, toGoal } from "../../../src/simulation/ai/board";
import { declarationIndex } from "../../../src/simulation/ai/planner";
import { type Candidate } from "../../../src/simulation/candidates";
import { catchers, isRealChance, mayTransfer, type Receiver, receivers } from "./geometry";
import { type HalfEnd, type PassReason } from "./observations";

const SHORTLIST = 4;

export function shortlistHasPass(plans: readonly Activation[], candidates: readonly Candidate[]): boolean {
  const seen = new Set<string>();
  const kept: Activation[] = [];
  for (const plan of plans) {
    if (kept.length >= SHORTLIST) break;
    const id = planIdentity(plan);
    if (seen.has(id) || declarationIndex(candidates, plan) < 0) continue;
    seen.add(id);
    kept.push(plan);
  }
  return kept.some((plan) => plan.action === "pass");
}

export interface PassReading {
  real: Receiver[];
  reason: Exclude<PassReason, "passed">;
  gap: number | null;
}

function reasonFor(real: readonly Receiver[], plans: ReadonlyMap<string, Activation>): Exclude<PassReason, "passed"> {
  if (real.some((r) => (plans.get(r.mate.id)?.value ?? 0) > 0)) return "outranked";
  if (real.some((r) => plans.has(r.mate.id))) return "below-zero";
  if (real.some((r) => r.inEndZone || r.available)) return "progress-filter";
  return "receiver-moved";
}

export function readPass(c: Context, carrier: FieldPlayer, top: Activation | undefined): PassReading | null {
  const real = receivers(c, carrier).filter((r) => isRealChance(r));
  if (real.length === 0) return null;
  const plans = new Map<string, Activation>();
  for (const plan of passActivations(c, carrier))
    if (plan.intent.kind === "pass") plans.set(plan.intent.to.id, plan);
  const best = Math.max(...real.map((r) => plans.get(r.mate.id)?.value ?? -Infinity));
  return {
    real,
    reason: reasonFor(real, plans),
    gap: top && Number.isFinite(best) ? top.value - best : null,
  };
}

export const rankReceivers = (real: readonly Receiver[]): Receiver[] =>
  [...real].sort(
    (a, b) => Number(b.canScore) - Number(a.canScore) || b.ahead - a.ahead || a.band - b.band
  );

function inRangeFromAnywhere(c: Context, carrier: FieldPlayer, at: Square): boolean {
  if (PassController.rangeValue(carrier.gridPosition, at) !== null) return true;
  for (const route of c.plainRoutes(carrier).values())
    if (PassController.rangeValue(route.to, at) !== null) return true;
  return false;
}

function reachesBeside(c: Context, carrier: FieldPlayer, mate: FieldPlayer): boolean {
  if (distance(carrier.gridPosition, mate.gridPosition) === 1) return true;
  const routes = c.routes(carrier);
  return neighbours(mate.gridPosition).some((s) => routes.has(key(s)));
}

const can = (c: Context, player: FieldPlayer, action: "move" | "pass" | "handoff") =>
  c.available.get(player.id)?.has(action) === true;

function scorers(c: Context, carrier: FieldPlayer): FieldPlayer[] {
  return catchers(c, carrier).filter((mate) => c.available.has(mate.id) && scoreChanceOf(c, mate) > 0);
}

function deepScore(c: Context, carrier: FieldPlayer): boolean {
  return catchers(c, carrier).some(
    (mate) =>
      c.available.has(mate.id) &&
      [...c.routes(mate).values()].some(
        (route) => toGoal(c.board, route.to) === 0 && inRangeFromAnywhere(c, carrier, route.to)
      )
  );
}

export type HalfOptions = Pick<HalfEnd, "run" | "handoff" | "pass" | "deep">;

export function halfOptions(c: Context, carrier: FieldPlayer): HalfOptions {
  const throws = carrier.stats.PA > 0 && mayTransfer(carrier) && can(c, carrier, "pass");
  const hands = mayTransfer(carrier) && can(c, carrier, "handoff");
  const ready = scorers(c, carrier);
  const inEndZone = catchers(c, carrier).filter((mate) => toGoal(c.board, mate.gridPosition) === 0);
  return {
    run: can(c, carrier, "move") && scoreChanceOf(c, carrier) > 0,
    handoff: hands && ready.some((mate) => reachesBeside(c, carrier, mate)),
    pass:
      throws &&
      [...ready, ...inEndZone].some((mate) => inRangeFromAnywhere(c, carrier, mate.gridPosition)),
    deep: throws && deepScore(c, carrier),
  };
}

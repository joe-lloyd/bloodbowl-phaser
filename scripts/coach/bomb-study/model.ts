import { catchModifier } from "../../../src/game/kickoff/ballConditions";
import { clampToPitch } from "../../../src/game/rules/pitchBounds";
import { isOnPitch } from "../../../src/game/rules/pitchSquares";
import { weatherEffects } from "../../../src/game/rules/weather";
import { type IGameService } from "../../../src/services/interfaces/IGameService";
import { type Player, hasTackleZone } from "../../../src/types/Player";

export interface Square {
  x: number;
  y: number;
}

export interface ThrowOdds {
  accurate: number;
  inaccurate: number;
  fumble: number;
}

export interface BombForecast {
  fumble: number;
  intercepted: number;
  caught: number;
  turnover: number;
  firstLanding: Map<string, number>;
  explodedAt: Map<string, number>;
  hit: Map<string, number>;
}

const MAX_RETHROWS = 5;
const NEGLIGIBLE = 1e-12;

const D8: readonly Square[] = [
  { x: -1, y: -1 },
  { x: 0, y: -1 },
  { x: 1, y: -1 },
  { x: -1, y: 0 },
  { x: 1, y: 0 },
  { x: -1, y: 1 },
  { x: 0, y: 1 },
  { x: 1, y: 1 },
];

export const squareKey = (s: Square): string => `${String(s.x)},${String(s.y)}`;

const add = (map: Map<string, number>, key: string, weight: number) => {
  map.set(key, (map.get(key) ?? 0) + weight);
};

export function successChance(target: number, modifier: number): number {
  let wins = 0;
  for (let roll = 1; roll <= 6; roll++) {
    const total = Math.min(6, roll + modifier);
    if (roll === 6 || (roll !== 1 && total >= target)) wins++;
  }
  return wins / 6;
}

export function throwOdds(target: number, modifier: number): ThrowOdds {
  let accurate = 0;
  let fumble = 0;
  for (let roll = 1; roll <= 6; roll++) {
    const total = Math.min(6, roll + modifier);
    if (roll === 6 || (roll !== 1 && total >= target)) accurate++;
    else if (roll === 1 || roll + modifier <= 1) fumble++;
  }
  return {
    accurate: accurate / 6,
    fumble: fumble / 6,
    inaccurate: (6 - accurate - fumble) / 6,
  };
}

export function scatter(from: Square): Map<string, number> {
  let paths = new Map<string, { at: Square; weight: number; done: boolean }>([
    [squareKey(from), { at: from, weight: 1, done: false }],
  ]);
  for (let step = 0; step < 3; step++) {
    const next = new Map<string, { at: Square; weight: number; done: boolean }>();
    for (const path of paths.values()) {
      if (path.done) {
        const key = `done:${squareKey(path.at)}`;
        const seen = next.get(key);
        next.set(key, { ...path, weight: (seen?.weight ?? 0) + path.weight });
        continue;
      }
      for (const d of D8) {
        const at = { x: path.at.x + d.x, y: path.at.y + d.y };
        const done = !isOnPitch(at);
        const key = `${done ? "done" : "live"}:${squareKey(at)}`;
        const seen = next.get(key);
        next.set(key, { at, weight: (seen?.weight ?? 0) + path.weight / 8, done });
      }
    }
    paths = next;
  }
  const landing = new Map<string, number>();
  for (const path of paths.values()) add(landing, squareKey(clampToPitch(path.at)), path.weight);
  return landing;
}

const parse = (key: string): Square => {
  const [x = 0, y = 0] = key.split(",").map(Number);
  return { x, y };
};

const chebyshev = (a: Square, b: Square) => Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y));

function rethrowTarget(service: IGameService, thrower: Player, here: Square): Square {
  let best: Square | undefined;
  let bestDistance = Infinity;
  for (const enemy of service.getOpponents(thrower.teamId)) {
    if (!enemy.gridPosition) continue;
    const d = chebyshev(enemy.gridPosition, here);
    if (d < bestDistance) {
      bestDistance = d;
      best = { ...enemy.gridPosition };
    }
  }
  return best ?? { ...here };
}

class Forecaster {
  readonly out: BombForecast = {
    fumble: 0,
    intercepted: 0,
    caught: 0,
    turnover: 0,
    firstLanding: new Map(),
    explodedAt: new Map(),
    hit: new Map(),
  };

  constructor(private readonly service: IGameService) {}

  explode(at: Square, weight: number): void {
    add(this.out.explodedAt, squareKey(at), weight);
    const direct = this.service.getPlayerAt(at.x, at.y);
    if (direct) add(this.out.hit, direct.id, weight);
    for (const d of D8) {
      const near = this.service.getPlayerAt(at.x + d.x, at.y + d.y);
      if (near && near.id !== direct?.id) add(this.out.hit, near.id, weight / 2);
    }
  }

  catchChance(player: Player): number {
    if (!player.gridPosition || !hasTackleZone(player)) return 0;
    const catcher = this.service.getCatchController();
    const marking = catcher.countMarkingOpponents(player.gridPosition, this.service.getOpponents(player.teamId));
    return successChance(player.stats.AG, catchModifier(this.service.getState()) - marking);
  }

  bestInterception(thrower: Player, from: Square, target: Square, accurate: boolean): { id: string; chance: number } | null {
    const passer = this.service.getPassController();
    const catcher = this.service.getCatchController();
    const throwingTeam = [thrower, ...this.service.getTeammates(thrower.id)];
    let best: { id: string; chance: number } | null = null;
    for (const e of passer.checkInterceptions({ from, target, opponents: this.service.getOpponents(thrower.teamId), isAccurate: accurate })) {
      const interceptor = this.service.getPlayerById(e.playerId);
      if (!interceptor) continue;
      const chance = successChance(interceptor.stats.AG, e.modifier - catcher.countMarkingOpponents(e.position, throwingTeam));
      if (!best || chance > best.chance) best = { id: interceptor.id, chance };
    }
    return best;
  }

  rethrow(holderId: string, depth: number, weight: number): void {
    const holder = this.service.getPlayerById(holderId);
    if (!holder?.gridPosition || weight < NEGLIGIBLE) return;
    if (depth + 1 >= MAX_RETHROWS) {
      this.explode(holder.gridPosition, weight);
      return;
    }
    this.resolve(holderId, rethrowTarget(this.service, holder, holder.gridPosition), depth + 1, weight);
  }

  land(at: Square, depth: number, weight: number): void {
    if (depth === 0) add(this.out.firstLanding, squareKey(at), weight);
    const occupant = this.service.getPlayerAt(at.x, at.y);
    const caught = occupant ? this.catchChance(occupant) : 0;
    if (occupant && caught > 0) {
      if (depth === 0) this.out.caught += weight * caught;
      this.rethrow(occupant.id, depth, weight * caught);
    }
    this.explode(at, weight * (1 - caught));
  }

  branch(thrower: Player, target: Square, accurate: boolean, depth: number, weight: number): void {
    if (!thrower.gridPosition || weight < NEGLIGIBLE) return;
    const interceptor = this.bestInterception(thrower, thrower.gridPosition, target, accurate);
    const intercepted = interceptor?.chance ?? 0;
    if (interceptor && intercepted > 0) {
      if (depth === 0) this.out.intercepted += weight * intercepted;
      this.rethrow(interceptor.id, depth, weight * intercepted);
    }
    const flying = weight * (1 - intercepted);
    if (accurate) {
      this.land(clampToPitch(target), depth, flying);
      return;
    }
    for (const [key, p] of scatter(target)) this.land(parse(key), depth, flying * p);
  }

  resolve(throwerId: string, target: Square, depth: number, weight: number): void {
    const thrower = this.service.getPlayerById(throwerId);
    if (!thrower?.gridPosition) return;
    const marking = this.service.getCatchController().countMarkingOpponents(thrower.gridPosition, this.service.getOpponents(thrower.teamId));
    const range = this.service.getPassController().measureRange(thrower.gridPosition, target);
    const modifier = range.modifier - marking + weatherEffects(this.service.getState().weather).passingAbility;
    const odds = throwOdds(thrower.stats.PA, modifier);
    if (depth === 0) this.out.fumble += weight * odds.fumble;
    this.out.turnover += weight * odds.fumble;
    this.explode(thrower.gridPosition, weight * odds.fumble);
    this.branch(thrower, target, true, depth, weight * odds.accurate);
    this.branch(thrower, target, false, depth, weight * odds.inaccurate);
  }
}

export function forecastBomb(service: IGameService, throwerId: string, target: Square): BombForecast {
  const forecaster = new Forecaster(service);
  forecaster.resolve(throwerId, target, 0, 1);
  return forecaster.out;
}

import { vi } from "vitest";
import { DiceController } from "../../../src/game/controllers/DiceController";
import { BallMovementController } from "../../../src/game/controllers/BallMovementController";
import { EventBus } from "../../../src/services/EventBus";
import { RNGService } from "../../../src/services/rng/RNGService";
import { createTestPlayer } from "../../fixtures/players";
import { createTestTeam } from "../../fixtures/teams";
import { PlayerStatus, type Player, type PlayerStats } from "../../../src/types/Player";
import type { Team } from "../../../src/types/Team";

type PlayerInput = Partial<Omit<Player, "stats" | "baseStats">> & {
  stats?: Partial<PlayerStats>;
  baseStats?: Partial<PlayerStats>;
};

export function playerWith(input: PlayerInput = {}): Player {
  const base = createTestPlayer();
  const { stats, baseStats, ...rest } = input;
  return {
    ...base,
    status: PlayerStatus.ACTIVE,
    ...rest,
    stats: { ...base.stats, ...stats },
    baseStats: { ...base.baseStats, ...baseStats },
  };
}

export function teamWith(input: Partial<Team>): Team {
  return { ...createTestTeam(), ...input };
}

const tracked = <A extends unknown[], R>(method: (...args: A) => R) => vi.fn<A, R>(method);

export function diceWith() {
  const dice = new DiceController(new EventBus(), new RNGService(1));
  const spies = {
    rollD3: tracked(dice.rollD3.bind(dice)),
    rollD6: tracked(dice.rollD6.bind(dice)),
    rollD8: tracked(dice.rollD8.bind(dice)),
    rollD16: tracked(dice.rollD16.bind(dice)),
    roll2D6: tracked(dice.roll2D6.bind(dice)),
    rollMultipleD8: tracked(dice.rollMultipleD8.bind(dice)),
    rollLowerOf2D6: tracked(dice.rollLowerOf2D6.bind(dice)),
    rollSkillCheck: tracked(dice.rollSkillCheck.bind(dice)),
  };
  return Object.assign(dice, { ...spies, spies });
}

export function movementWith() {
  const movement = new BallMovementController(diceWith());
  const spies = {
    bounce: tracked(movement.bounce.bind(movement)),
    scatter: tracked(movement.scatter.bind(movement)),
    deviate: tracked(movement.deviate.bind(movement)),
  };
  return Object.assign(movement, { ...spies, spies });
}

export function busWith() {
  const bus = new EventBus();
  const spies = { emit: tracked(bus.emit.bind(bus)) };
  return Object.assign(bus, { ...spies, spies });
}

export function skillCheckWith(input: Partial<ReturnType<DiceController["rollSkillCheck"]>>) {
  return { success: true, roll: 6, effectiveTotal: 6, needed: 3, ...input };
}

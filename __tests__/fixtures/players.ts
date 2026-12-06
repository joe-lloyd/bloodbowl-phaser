import { type Player } from "../../src/types/Player.js";
import { PlayerBuilder } from "../utils/test-builders";

export function createTestPlayer(overrides?: Partial<Player>): Player {
  const player = new PlayerBuilder().build();
  return { ...player, ...overrides };
}

import type { Player } from "@/types/Player";
import type { DiceController } from "../controllers/DiceController";

interface Drawing {
  diceController: DiceController;
  diceShown: () => Promise<void>;
}

interface Draw {
  reason: string;
  teamId: string;
  pool: Player[];
  count: number;
}

interface Slot {
  draw: Draw;
  accepted: number;
  roll: number;
}

const slotsOf = (draws: readonly Draw[]): Slot[] =>
  draws.flatMap((draw) =>
    Array.from({ length: Math.min(draw.count, draw.pool.length) }, (_, taken) => {
      const size = draw.pool.length - taken;
      return { draw, accepted: 16 - (16 % size), roll: 0 };
    })
  );

export async function drawPlayers(
  { diceController, diceShown }: Drawing,
  draws: readonly Draw[]
): Promise<Player[][]> {
  const slots = slotsOf(draws);
  const open = () => slots.filter(({ roll }) => roll === 0);
  for (let waiting = open(); waiting.length > 0; waiting = open()) {
    for (const slot of waiting) {
      const roll = diceController.rollD16(slot.draw.reason, slot.draw.teamId);
      if (roll <= slot.accepted) slot.roll = roll;
    }
    await diceShown();
  }
  return draws.map((draw) => {
    const pool = [...draw.pool];
    return slots
      .filter((slot) => slot.draw === draw)
      .flatMap(({ roll }) => pool.splice((roll - 1) % pool.length, 1));
  });
}

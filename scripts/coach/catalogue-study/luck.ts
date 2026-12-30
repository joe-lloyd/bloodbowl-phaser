import type { HeadlessGame } from "../../../src/headless/HeadlessGame";
import { GameEventNames } from "../../../src/types/events";
import { rollName, sideOf, watchRolls } from "../roll-worth/rolls";
import { type Side, viewOf } from "../roll-worth/scene";
import { worthOf } from "../roll-worth/worth";

export interface LuckTally {
  side: Side;
  roll: string;
  rolls: number;
  chance: number;
  successes: number;
}

const BLOCK_FACES: Record<string, readonly string[]> = {
  "Block knock": ["pow", "pow-dodge"],
  "Block skull": ["skull"],
  "Block both down": ["both-down"],
};

export function createLuckLedger(game: HeadlessGame) {
  const tallies = new Map<string, LuckTally>();
  const add = ({ side, roll, rolls, chance, successes }: LuckTally) => {
    const key = `${String(side)}|${roll}`;
    const tally = tallies.get(key) ?? { side, roll, rolls: 0, chance: 0, successes: 0 };
    tally.rolls += rolls;
    tally.chance += chance;
    tally.successes += successes;
    tallies.set(key, tally);
  };

  const onNativeRolls = watchRolls(game, (scene, roll) => {
    const { side, chance, success } = roll;
    const worth = worthOf(viewOf(scene, roll));
    add({ side, roll: roll.roll, rolls: 1, chance, successes: Number(success) });
    add({ side, roll: "Worth", rolls: 1, chance: chance * worth, successes: Number(success) * worth });
  });

  game.ctx.eventBus.on(GameEventNames.DiceRoll, (data) => {
    const side = sideOf(game, data);
    const faces = data.value;
    if (side === null || rollName(data.rollType) !== "Block Roll" || !Array.isArray(faces)) return;
    for (const [roll, kinds] of Object.entries(BLOCK_FACES))
      add({
        side,
        roll,
        rolls: faces.length,
        chance: (faces.length * kinds.length) / 6,
        successes: faces.filter((face) => kinds.some((kind) => kind === face)).length,
      });
  });

  return { onNativeRolls, snapshot: () => [...tallies.values()] };
}

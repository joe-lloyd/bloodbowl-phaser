import { loadRustModule } from "../../boundary/rustHost";
import type { DieFrame, DieImpact, Throw } from "./dicePhysics";
import type { DiceKind } from "./diceScene";

const SIDES = { d6: 6, d8: 8, d16: 16, block: 6 };
const STRIDE = 8;

function pose(data: Float64Array, start: number): DieFrame {
  const part = (index: number) => {
    const value = data[start + index];
    if (value === undefined) throw new Error("Missing die position");
    return value;
  };
  return [part(0), part(1), part(2), part(3), part(4), part(5), part(6)];
}

function recordImpact(impacts: DieImpact[], last: Map<number, DieImpact>, hit: DieImpact) {
  const previous = last.get(hit.die);
  if (previous && hit.frame - previous.frame < 2) {
    previous.strength = Math.max(previous.strength, hit.strength);
    return;
  }
  last.set(hit.die, hit);
  impacts.push(hit);
}

export function readTrajectory(data: Float64Array, count: number): Throw {
  const frames: DieFrame[][] = [];
  const impacts: DieImpact[] = [];
  const last = new Map<number, DieImpact>();
  const end = data.length - count;
  if (count < 1 || end < 1 || end % (count * STRIDE) !== 0) throw new Error("Invalid dice trajectory");
  for (let start = 0; start < end; start += count * STRIDE) {
    const frame: DieFrame[] = [];
    for (let die = 0; die < count; die++) {
      const offset = start + die * STRIDE;
      frame.push(pose(data, offset));
      const strength = data[offset + 7];
      if (strength) recordImpact(impacts, last, { frame: frames.length, die, strength });
    }
    frames.push(frame);
  }
  if (count > 3) {
    const end2 = frames.at(-1)!;
    const moving = frames.findLastIndex((f) => f.some((d, i) => d.some((v, k) => Math.abs(v - end2[i]![k]!) > 0.02)));
    frames.length = Math.min(frames.length, moving + 8);
  }
  return { frames, impacts, ups: [...data.subarray(end)] };
}

export async function simulateTray(kinds: readonly DiceKind[]): Promise<Throw> {
  const { Host } = await loadRustModule();
  const data = Host.throwTray(Uint8Array.from(kinds, kind => SIDES[kind]), Math.floor(Math.random() * 2 ** 32));
  if (!data) throw new Error("The dice did not settle");
  return readTrajectory(data, kinds.length);
}

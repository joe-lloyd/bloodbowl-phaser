import type { ActTwo } from "../../../boundary/careerActTwo";
import type { Scene } from "../story";
import { alf, portraits, ref } from "./portraits";

const founders = ["ash", "minn", "nell", "brass", "wick", "pip"] as const;

type Beat = Scene["words"][number];

function recast(beat: Beat, stand: (actor: number) => number): Beat {
  const swap = <T,>(parts: Partial<Record<number, T>>) =>
    Object.fromEntries(Object.entries(parts).map(([actor, part]) => [stand(Number(actor)), part]));
  return {
    ...beat, speaker: stand(beat.speaker), cast: beat.cast.map(actor => stand(actor)), onStage: beat.onStage.map(actor => stand(actor)),
    poses: swap(beat.poses), moods: swap(beat.moods),
  };
}

export function understudied(scene: Scene, { club }: Pick<ActTwo, "club">): Scene {
  const billed = new Set(scene.words.flatMap(beat => beat.cast));
  const present = founders.filter(key => club.some(player => player.cast === key));
  const absent = founders.filter(key => !present.includes(key)).map(key => portraits[key]).filter(actor => billed.has(actor));
  if (absent.length === 0) return scene;
  const free = [alf, ...present.map(key => portraits[key]), ref].filter(actor => !billed.has(actor));
  const cover = new Map<number, number>(absent.map((actor, i) => [actor, free[i] ?? ref]));
  return { ...scene, words: scene.words.map(beat => recast(beat, actor => cover.get(actor) ?? actor)) };
}

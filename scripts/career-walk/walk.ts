import { isDeepStrictEqual } from "node:util";
import type { Career } from "../../src/boundary/career";
import type { ActTwo } from "../../src/boundary/careerActTwo";
import type { Drive } from "../../src/ui/career/drives";
import { entry } from "../../src/ui/career/squad";
import { me, personName, type Scene } from "../../src/ui/career/story";
import { placed } from "../../src/ui/career/act2/script";
import { understudied } from "../../src/ui/career/act2/understudy";
import { saveAndReload } from "./device";
import { playDrive } from "./match";

const unwritten = /undefined|NaN|\[object/;
const seedsPerCareer = 1000;

export class Walk {
  run: Career;
  readonly random: () => number;
  readonly log: string[] = [];
  readonly tally = { matches: 0, drives: 0, scenes: 0, reloads: 0, retries: 0 };
  private readonly seed: number;
  private rolls = 0;

  constructor(run: Career, seed: number, random: () => number) {
    this.run = run;
    this.seed = seed;
    this.random = random;
  }

  get two() {
    const { actTwo } = this.run;
    if (!actTwo) throw new Error("Act II has not begun");
    return placed(actTwo);
  }

  nextSeed() {
    this.rolls += 1;
    return this.seed * seedsPerCareer + this.rolls;
  }

  pick<T>(list: readonly T[]) { return entry(list, Math.floor(this.random() * list.length)); }

  shuffle = (ids: string[]) => {
    const order = new Map(ids.map(id => [id, this.random()]));
    return [...ids].sort((a, b) => (order.get(a) ?? 0) - (order.get(b) ?? 0));
  };

  save(run: Career) {
    const back = saveAndReload(run);
    if (!isDeepStrictEqual(structuredClone(back), structuredClone(run))) throw new Error("the save changed when it was read back");
    this.tally.reloads += 1;
    this.run = back;
  }

  keep(actTwo: ActTwo) { this.save({ ...this.run, actTwo }); }

  read(scene: Scene, two?: ActTwo) {
    this.tally.scenes += 1;
    const { title, words } = two ? understudied(scene, two) : scene;
    if (words.length === 0) throw new Error("nobody speaks in " + title);
    for (const { text, speaker } of words) {
      if (text.trim() === "" || unwritten.test(text)) throw new Error("broken line in " + title + ": " + text);
      if (speaker !== me) personName(speaker);
    }
    const replies = words.findLast(line => line.replies)?.replies ?? [];
    return Math.floor(this.random() * replies.length);
  }

  async drive(drive: Drive) {
    this.tally.drives += 1;
    return playDrive(drive, this.nextSeed());
  }
}

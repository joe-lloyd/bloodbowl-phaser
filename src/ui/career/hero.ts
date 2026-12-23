import type { Career, Outing } from "../../boundary/career";
import { recruitment } from "./week";

const portraits = {
  Human: { original: "Male", Male: 0, Female: 15 },
  Orc: { original: "Female", Male: 16, Female: 1 },
  Elf: { original: "Male", Male: 2, Female: 17 },
  "Chaos cultist": { original: "Female", Male: 18, Female: 3 },
  Necromancer: { original: "Male", Male: 4, Female: 19 },
  Skaven: { original: "Male", Male: 40, Female: 41 },
  Goblin: { original: "Male", Male: 42, Female: 43 },
  "Wood Elf": { original: "Female", Male: 44, Female: 45 },
} as const;

export function heroLook({ origin, gender }: Pick<Career, "origin" | "gender">) {
  const pair = portraits[origin];
  const selected = gender ?? pair.original;
  const face = pair[selected];
  return { face, body: selected === "Female" ? "f" : "m" };
}

const trialGround = 0;

export function heroArt(run: Pick<Career, "origin" | "gender" | "results" | "week">, place = trialGround) {
  const hearingVerdict = run.results.length === 1 && run.week?.honest === undefined && place === trialGround;
  const kit = run.results.length === 0 || hearingVerdict ? "" : "-club";
  return "/career/actor" + String(heroLook(run).face) + kit + ".webp";
}

export function hasMoods(actor: number) {
  return actor === 9 || actor === 14;
}

const linearSigning: Partial<Record<number, number>> = { 5: 2, 7: 2, 8: 3, 13: 4, 14: 6 };
const weekSigning: Partial<Record<number, Outing>> = { 5: "Pip", 7: "Nell", 8: "Wick" };

function signingPlayed(run: Pick<Career, "results" | "week">, stop: Outing) {
  const signings = run.week?.days.filter(recruitment) ?? [];
  const index = signings.indexOf(stop);
  return index !== -1 && run.results.length > index + 1;
}

export function inKit(run: Pick<Career, "results" | "week">, actor: number) {
  const signing = linearSigning[actor];
  if (signing === undefined || run.results.length >= 7) return true;
  if (!run.week) return run.results.length >= signing;
  const stop = weekSigning[actor];
  return stop ? signingPlayed(run, stop) : run.results.length >= 2;
}

export function expression(actor: number, mood?: string, kit = true) {
  const alternate = hasMoods(actor) && (mood === "fired" || mood === "quiet");
  const clothes = kit || linearSigning[actor] === undefined ? "" : "-street";
  const suffix = alternate ? "-" + mood : "";
  return { alternate, src: "/career/actor" + String(actor) + clothes + suffix + ".webp" };
}

export const facesLeft: ReadonlySet<number> = new Set([0, 1, 10, 11, 12, 13, 14, 21, 23, 26, 27, 28, 30, 32, 34]);

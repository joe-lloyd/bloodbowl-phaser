import { existsSync } from "node:fs";
import { expect, it } from "vitest";
import type { Career, Outing, Result } from "../../src/boundary/career";
import { expression, heroArt, inKit } from "../../src/ui/career/hero";

const played: Result = { side: "us", scorer: "", number: 1, turns: 2, dead: [], hurt: [], choice: 0 };

function run(matches: number, days?: Outing[]): Pick<Career, "results" | "week"> {
  return { results: Array.from({ length: matches }, () => played), ...(days && { week: { days } }) };
}

const [pip, nell, wick, kit, minn, ash] = [5, 7, 8, 9, 13, 14];

it.each([
  { name: "Pip at the pub before the shirts match", career: run(1), actor: pip, art: "actor5-street" },
  { name: "Pip once the shirts are won", career: run(2), actor: pip, art: "actor5" },
  { name: "Wick at the sluice", career: run(2), actor: wick, art: "actor8-street" },
  { name: "Wick at the fish market", career: run(3), actor: wick, art: "actor8" },
  { name: "Minn at the fish market", career: run(3), actor: minn, art: "actor13-street" },
  { name: "Minn on the return drive", career: run(4), actor: minn, art: "actor13" },
  { name: "Ash at the team sheet", career: run(5), actor: ash, art: "actor14-street-quiet" },
  { name: "Ash taking the eighth shirt", career: run(6), actor: ash, art: "actor14-quiet" },
  { name: "Kit, who already plays for Crown", career: run(0), actor: kit, art: "actor9-quiet" },
  { name: "Ash at supper in the week", career: run(1, []), actor: ash, art: "actor14-street-quiet" },
  { name: "Ash after the first match of the week", career: run(2, ["Training", "Pip"]), actor: ash, art: "actor14-quiet" },
  { name: "Pip before his match", career: run(1, ["Pip"]), actor: pip, art: "actor5-street" },
  { name: "Pip after his match", career: run(2, ["Pip"]), actor: pip, art: "actor5" },
  { name: "Nell while Wick signs first", career: run(2, ["Wick", "Nell"]), actor: nell, art: "actor7-street" },
  { name: "Nell after her own match", career: run(3, ["Wick", "Training", "Nell"]), actor: nell, art: "actor7" },
  { name: "Nell on the winter road", career: run(8, []), actor: nell, art: "actor7" },
])("$name", ({ career, actor, art }) => {
  const src = expression(actor, "quiet", inKit(career, actor)).src;
  expect(src).toBe("/career/" + art + ".webp");
  expect(existsSync("public" + src)).toBe(true);
});

it.each([
  { name: "at the trial", career: run(0, []), place: 5, art: "actor42" },
  { name: "hearing who got the last place", career: run(1, []), place: 0, art: "actor42" },
  { name: "home for supper", career: run(1, []), place: 1, art: "actor42-club" },
  { name: "back at Crown to fetch Brass", career: { ...run(1), week: { days: [], honest: false } }, place: 0, art: "actor42-club" },
  { name: "hearing the verdict on the original route", career: run(1), place: 0, art: "actor42" },
  { name: "at the pub on the original route", career: run(1), place: 1, art: "actor42-club" },
  { name: "on the save card for the verdict", career: run(1, []), place: undefined, art: "actor42" },
  { name: "on the save card after supper", career: { ...run(1), week: { days: [], honest: true } }, place: undefined, art: "actor42-club" },
])("dresses the player in Crown red only under Venn: $name", ({ career, place, art }) => {
  expect(heroArt({ origin: "Goblin", gender: "Male", ...career }, place)).toBe("/career/" + art + ".webp");
});

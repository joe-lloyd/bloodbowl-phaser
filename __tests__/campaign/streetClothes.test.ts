import { existsSync } from "node:fs";
import { expect, it } from "vitest";
import type { Career, Outing, Result } from "../../src/boundary/career";
import { expression, inKit } from "../../src/ui/career/hero";

const played: Result = { side: "us", scorer: "", number: 1, turns: 2, dead: [], hurt: [], choice: 0 };

function run(matches: number, days?: Outing[]): Pick<Career, "results" | "week"> {
  return { results: Array.from({ length: matches }, () => played), ...(days && { week: { days } }) };
}

const [pip, nell, wick, kit, minn, ash] = [5, 7, 8, 9, 13, 14];

it.each([
  ["Pip at the pub before the shirts match", run(1), pip, false],
  ["Pip once the shirts are won", run(2), pip, true],
  ["Wick at the sluice", run(2), wick, false],
  ["Wick at the fish market", run(3), wick, true],
  ["Minn at the fish market", run(3), minn, false],
  ["Minn on the return drive", run(4), minn, true],
  ["Ash at the team sheet", run(5), ash, false],
  ["Ash taking the eighth shirt", run(6), ash, true],
  ["Kit, who already plays for Crown", run(0), kit, true],
  ["Ash at supper in the week", run(1, []), ash, false],
  ["Ash after the first match of the week", run(2, ["Training", "Pip"]), ash, true],
  ["Pip before his match", run(1, ["Pip"]), pip, false],
  ["Pip after his match", run(2, ["Pip"]), pip, true],
  ["Nell while Wick signs first", run(2, ["Wick", "Nell"]), nell, false],
  ["Nell after her own match", run(3, ["Wick", "Training", "Nell"]), nell, true],
  ["Nell on the winter road", run(8, []), nell, true],
])("%s", (_, career, actor, dressed) => {
  expect(inKit(career, actor)).toBe(dressed);
  const art = expression(actor, "quiet", dressed).src;
  expect(art.includes("-street")).toBe(!dressed && actor !== kit);
  expect(existsSync("public" + art.replace("-quiet", ""))).toBe(true);
});

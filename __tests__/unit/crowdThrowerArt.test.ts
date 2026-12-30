import { readFileSync } from "node:fs";
import { expect, it } from "vitest";

const drawn = readFileSync("rust/data/crowd-throwers.txt", "utf8")
  .trim()
  .split("\n")
  .map((line) => line.split(" "));

it.each([
  { name: "dwarf", folder: "crowd-throwers" },
  { name: "darkElf", folder: "crowd-throwers" },
  { name: "troll", folder: "crowd-throwers" },
  { name: "halfling", folder: "crowd-throwers" },
  { name: "goblin", folder: "crowd-gang" },
])("the $name of the crowd has every picture the pitch asks for", ({ name, folder }) => {
  const atlas: { frames: Record<string, unknown> } = JSON.parse(
    readFileSync(`public/sprites/${folder}/${name}.json`, "utf8")
  );
  const wanted = drawn.flatMap(([who, frame]) => (who === name && frame ? [frame] : []));
  expect(wanted.length).toBeGreaterThan(20);
  expect(wanted.filter((frame) => !(frame in atlas.frames))).toEqual([]);
});

import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { z } from "zod";
import { parseJson } from "../../src/boundary/json";

const atlasSchema = z.object({ frames: z.record(z.string(), z.unknown()) });
const drawn = readFileSync("rust/data/crowd-throwers.txt", "utf8")
  .trim()
  .split("\n")
  .map((line) => line.split(" "));

function wantedOf(name: string): string[] {
  return drawn.flatMap(([who, frame]) => (who === name && frame ? [frame] : []));
}

function paintedOf(path: string): Record<string, unknown> {
  return parseJson(readFileSync(`public/sprites/${path}.json`, "utf8"), atlasSchema).frames;
}

it.each([
  { name: "dwarf", folder: "crowd-throwers" },
  { name: "darkElf", folder: "crowd-throwers" },
  { name: "troll", folder: "crowd-throwers" },
  { name: "halfling", folder: "crowd-throwers" },
  { name: "goblin", folder: "crowd-gang" },
])("the $name of the crowd has every picture the pitch asks for", ({ name, folder }) => {
  const painted = paintedOf(`${folder}/${name}`);
  const wanted = wantedOf(name);
  expect(wanted.length).toBeGreaterThan(20);
  expect(wanted.filter((frame) => !(frame in painted))).toEqual([]);
});

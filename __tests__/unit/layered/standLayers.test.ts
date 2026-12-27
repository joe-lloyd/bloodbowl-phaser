import { mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, expect, it } from "vitest";
import { packLayer, readLayerFiles } from "../../../scripts/sprites/spriteFiles";
import { writeStandLayers } from "../../../scripts/stand-layers";
import { standFrames } from "../../../src/game/presentation/layered/standFrames";

const BODY = "sprites/bloodbowl/orc/layered/blitzer";
const names = ["idle/s/1", ...standFrames(1)];

function art(shade: number): Buffer {
  return packLayer({
    frames: Object.fromEntries(names.map((name, at) => [name, [0, 0, 1, 1, at]])),
    pixels: names.length,
    planes: new Uint8Array(3 * names.length).fill(shade),
    palette: { colors: ["#112233"], kit1: [], kit2: [], tones: [1] },
  });
}

let home = "";
beforeEach(() => {
  home = mkdtempSync(path.join(tmpdir(), "stand-layers-"));
});
afterEach(() => {
  rmSync(home, { recursive: true, force: true });
});

async function build(name: string, shade: number) {
  const site = path.join(home, name);
  mkdirSync(path.join(site, BODY), { recursive: true });
  writeFileSync(path.join(site, BODY, "base.layer"), art(shade));
  const run = await writeStandLayers(site, path.join(home, "kept"));
  const stand = readLayerFiles(path.join(site, BODY, "stand"));
  return { run, frames: Object.keys(stand.frames).length, shade: stand.planes[0] };
}

it("makes a player's still pictures once, and again only when the art changes", async () => {
  expect(await build("first", 7)).toEqual({ run: { bodies: 1, made: 1 }, frames: 16, shade: 7 });
  expect(await build("same-art", 7)).toEqual({ run: { bodies: 1, made: 0 }, frames: 16, shade: 7 });
  expect(await build("new-art", 9)).toEqual({ run: { bodies: 1, made: 1 }, frames: 16, shade: 9 });
  expect(readdirSync(path.join(home, "kept"))).toHaveLength(1);
});

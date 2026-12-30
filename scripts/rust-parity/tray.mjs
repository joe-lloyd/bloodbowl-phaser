import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { Quaternion } from "three";
import { Host, initSync } from "../../public/rust/web.js";
import { simulate as cannon } from "../../src/ui/dice/cannonTray.ts";
import { upFace } from "../../src/ui/dice/dicePhysics.ts";
import { readTrajectory } from "../../src/ui/dice/traySimulation.ts";

initSync({ module: readFileSync(new URL("../../public/rust/web_bg.wasm", import.meta.url)) });

const groups = [
  ["d6"],
  ["d8"],
  ["d16"],
  ["d6", "d6"],
  ["block", "block", "block"],
  ["d6", "d8", "d16"],
  ["d6", "d6", "d6", "d6", "d6", "d6"],
  ["d6", "d8", "d16", "d6", "d8", "d16"],
];

function check(result, kinds) {
  const end = result.frames.at(-1);
  assert.equal(end.length, kinds.length);
  assert(result.impacts.length > 0);
  for (const [index, pose] of end.entries()) {
    const rotation = new Quaternion().fromArray(pose, 3);
    const { dot, face } = upFace(rotation, kinds[index]);
    assert(dot > 0.97);
    assert.equal(face, result.ups[index]);
  }
}

function time(kinds, run) {
  const ms = [];
  for (let seed = 0; seed < 100; seed++) {
    const start = performance.now();
    const result = run(seed);
    ms.push(performance.now() - start);
    check(result, kinds);
  }
  ms.sort((a, b) => a - b);
  return [ms[49], ms[94]].map(value => value.toFixed(2)).join(" / ");
}

process.stdout.write("Milliseconds per throw, median / 95th percentile\n");
for (const kinds of groups) {
  const sides = Uint8Array.from(kinds, kind => kind === "block" ? 6 : Number(kind.slice(1)));
  const rust = time(kinds, seed => {
    const path = Host.throwTray(sides, seed);
    assert(path, `Unsettled throw with seed ${seed} and dice ${kinds.join(", ")}`);
    return readTrajectory(path, kinds.length);
  });
  const js = time(kinds, () => cannon(kinds));
  process.stdout.write(`${kinds.join(" ")}  Rust ${rust}  Cannon ${js}\n`);
}

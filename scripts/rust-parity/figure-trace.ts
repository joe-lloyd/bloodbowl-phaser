import { appearanceOf } from "../../src/game/names/playerIdentity";
import { fixtureValue } from "../../src/testing/fixtureValue";
import { gridToPixel } from "../../src/game/elements/GridUtils";
import { dodgeDuration, dodgeEase, dodgeFrame, spillFacing, swingFrame, swingReach, SWING_MS } from "../../src/game/presentation/dodgeMotion";
import { jumpDuration, jumpPose } from "../../src/game/presentation/jumpMotion";
import { lookTextureKey, matchFrameNames, layeredArt } from "../../src/game/presentation/layered/layeredModels";
import { facingForStep, frameName, modelArt } from "../../src/game/presentation/playerArt";
import { bargeFrame, bargeReach, knockFrame, staggerProgress, KNOCK_MS, STAGGER_MS } from "../../src/game/presentation/pushMotion";
import { ballGrip } from "../../src/game/elements/ballGrip";

const linear = (from: number, to: number, share: number) => (to - from) * share + from;
const at = (x: number, y: number) => gridToPixel(x, y);
const n = (value: number, digits = 1) => value.toFixed(digits).replace(/^-(0\.?0*)$/, "$1");
const art = modelArt("human_lineman");
const show = (title: string, lines: string[]) => {
  console.log(`== ${title}`);
  for (const line of lines) console.log(JSON.stringify(line));
};
const steps = (duration: number, tick: number) =>
  Array.from({ length: Math.ceil(duration / tick) }, (_, i) => Math.min(duration, (i + 1) * tick));

show("facing", [[1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, -1], [3, 1], [2, 1], [0, 0]].map(([x = 0, y = 0]) => {
  const from = at(5, 5);
  const to = at(5 + x, 5 + y);
  return String(facingForStep(to.x - from.x, to.y - from.y));
}));

const [from, to] = [at(5, 3), at(7, 5)];
show("jump", steps(jumpDuration("leap"), 60).map((elapsed) => {
  const pose = jumpPose("leap", elapsed);
  const name = pose.airborne ? frameName("run", "se", 3) : "idle";
  return `${name} ${n(linear(from.x, to.x, pose.progress))} ${n(linear(from.y, to.y, pose.progress))} lift ${n(pose.lift)} tilt ${n(pose.tilt)} tall ${n(1 - 0.13 * pose.squash, 3)}`;
}));

const [here, there] = [at(5, 3), at(6, 3)];
for (const smooth of [true, false]) {
  const body = { art, facing: "e" as const, smooth };
  const motion = { duration: dodgeDuration(true, 50), failed: true, marker: at(5, 4) };
  const landing = { ...body, facing: spillFacing(motion.marker, there, body) };
  const progress = dodgeEase(motion);
  show(`failed dodge, smooth ${String(smooth)}`, steps(motion.duration, 60).map((elapsed) => {
    const falling = elapsed > 210;
    const share = progress(elapsed / motion.duration);
    const dip = smooth || falling ? 0 : swingReach(Math.min(elapsed, SWING_MS));
    return `${dodgeFrame(falling ? landing : body, motion, elapsed)} ${n(linear(here.x, there.x, share))} ${n(linear(here.y, there.y, share))} tilt ${n(22 * dip)}`;
  }));
}
const slip = { duration: dodgeDuration(false, 50), failed: false, marker: undefined };
show("dodge", steps(slip.duration, 60).map((elapsed) => {
  const share = dodgeEase(slip)(elapsed / slip.duration);
  return `${dodgeFrame({ art, facing: "e", smooth: true }, slip, elapsed)} ${n(linear(here.x, there.x, share))}`;
}));
show("swing", steps(SWING_MS, 70).map((elapsed) => `${swingFrame({ art, facing: "e", smooth: true }, elapsed)} ${swingFrame({ art, facing: "e", smooth: false }, elapsed)} ${n(swingReach(elapsed), 3)}`));
show("barge", steps(520, 40).map((elapsed) => `${bargeFrame({ art, facing: "e", posed: true }, elapsed)} ${bargeFrame({ art, facing: "e", posed: false }, elapsed)} ${n(bargeReach(elapsed), 3)}`));
show("knocked over", steps(KNOCK_MS, 40).map((elapsed) => `${knockFrame("w", elapsed, 16)} ${n(linear(here.x, there.x, staggerProgress(elapsed / STAGGER_MS)))} ${n(linear(here.y, there.y, staggerProgress(elapsed / STAGGER_MS)))}`));

const colors = { primary: 0x1e3a5f, secondary: 0xffffff };
show("looks", ["p-1", "player-7", "Grim", "x"].map((id) => {
  const player = { id, positionName: "Human Lineman" };
  const appearance = appearanceOf(player, "Human");
  return String(lookTextureKey({ model: "human_lineman", appearance, colors }));
}));
const frames = matchFrameNames(fixtureValue(layeredArt("human_lineman")));
show("names", [String(frames.length), frames[0] ?? "", frames.at(-1) ?? ""]);
show("grips", [ballGrip("career_ash", "idle/s/3"), ballGrip("simyin_gorilla", "run/ne/7"), ballGrip("hung_lineman", "pass/e/8", "f"), ballGrip("hung_lineman", "pass/e/8", "m")].map((grip) => JSON.stringify(grip)));

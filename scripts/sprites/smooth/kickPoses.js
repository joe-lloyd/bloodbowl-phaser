const OUT = [
  { upper: [-20, -70], fore: [-45, -60] },
  { upper: [-20, 70], fore: [-45, 60] },
];
const THROWN = [
  { upper: [-75, -45], fore: [-95, -30] },
  { upper: [45, 40], fore: [15, 35] },
];

const kickSteps = [
  { from: 98, face: 98, pitch: 6, lean: 6, twist: -10, arms: OUT, legs: [[-24, 12], [30, 78, 40]] },
  { from: 98, face: 104, pitch: 10, lean: 6, twist: -24, arms: OUT, legs: [[-14, 10], [52, 128, 70]] },
  { from: 98, face: 104, pitch: 2, lean: 2, twist: -6, arms: OUT, legs: [[-6, 10], [4, 84, 40]] },
  { from: 98, face: 110, pitch: 0, lean: 6, head: 16, twist: 10, arms: THROWN, legs: [[2, 16], [-21, 6, -10]] },
  { from: 98, face: 110, pitch: -11, lean: -4, head: 10, twist: 26, arms: THROWN, legs: [[6, 14], [-60, -48, -48]] },
  { from: 98, face: 110, pitch: -13, lean: -4, head: 8, twist: 26, arms: THROWN, legs: [[6, 14], [-67, -57, -54]] },
  { from: 98, face: 104, pitch: -4, twist: 8, arms: OUT, legs: [[0, 12], [-46, 8, -10]] },
];

const strictSkeleton = skeleton;

function bestLeg(rig, side) {
  const loose = range(3, rig.meta.bones - 2).flatMap((i) => {
    const hip = sharedPivot(rig, 0, i);
    const ankle = sharedPivot(rig, i + 1, i + 2);
    const off = Math.abs(hip[1]) + Math.abs(hip[0] - ankle[0]) + Math.abs(ankle[1]);
    const isLeg = hip[0] * side > 2 && Math.abs(hip[2]) < 18 && ankle[2] < hip[2] - 12 && off < 3;
    return isLeg ? [{ i, off }] : [];
  });
  return loose.sort((a, b) => a.off - b.off)[0]?.i;
}

skeleton = function looseSkeleton(rig) {
  const found = strictSkeleton(rig);
  if (found.legs.length === 2) return found;
  const legs = [-1, 1].map((side) => bestLeg(rig, side)).filter((leg) => leg !== undefined);
  return { ...found, legs: legs.sort((a, b) => a - b) };
};

function kickPoses(rig) {
  const bodyRig = mapSkeleton(rig);
  if (!onOwnFeet(rig, bodyRig)) return [];
  return kickSteps.map((step) => {
    const pose = shove({ rig, bodyRig, posed: true }, step);
    if (!pose.every(Number.isFinite)) throw Error("Bad kick");
    ground(rig, pose, true);
    return { clip: "kick", pose, idx: step.face, yaw: 0 };
  });
}

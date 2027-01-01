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

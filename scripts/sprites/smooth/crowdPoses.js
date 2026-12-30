const GUARD = { upper: [-38, 5], fore: [-140, 25] };
const PULLED = { upper: [40, -20], fore: [-45, -5] };
const HANG = { upper: [-8, 12], fore: [-25, 5] };
const WINGS = [
  { upper: [-20, -70], fore: [-45, -60] },
  { upper: [-20, 70], fore: [-45, 60] },
];
const THROWN = [
  { upper: [-75, -45], fore: [-95, -30] },
  { upper: [45, 40], fore: [15, 35] },
];

const crowdMoves = {
  punch: [
    { from: 98, face: 98, pitch: 2, lean: -2, twist: 34, head: 4, arms: [GUARD, { upper: [30, 35], fore: [-75, 20] }], legs: [[-28, 14], [18, 34, 18]] },
    { from: 98, face: 104, pitch: 0, lean: -8, twist: 62, head: 6, arms: [GUARD, { upper: [58, 30], fore: [-50, 15] }], legs: [[-34, 12], [26, 44, 26]] },
    { from: 98, face: 104, pitch: 8, lean: 4, twist: 14, arms: [GUARD, { upper: [-30, 45], fore: [-88, 20] }], legs: [[-42, 14], [30, 46, 30]] },
    { from: 98, face: 110, pitch: 15, lean: 10, twist: -44, head: -14, arms: [PULLED, { upper: [-122, 40], fore: [-124, 34] }], legs: [[-52, 14], [40, 52, 42]] },
    { from: 98, face: 110, pitch: 18, lean: 12, twist: -54, head: -16, arms: [PULLED, { upper: [-126, 44], fore: [-128, 38] }], legs: [[-56, 16], [44, 54, 46]] },
    { from: 98, face: 110, pitch: 16, lean: 10, twist: -74, head: -12, arms: [PULLED, { upper: [-104, 20], fore: [-112, -20] }], legs: [[-52, 16], [42, 52, 42]] },
    { from: 98, face: 104, pitch: 8, lean: 4, twist: -34, head: -4, arms: [HANG, { upper: [-45, 5], fore: [-70, -20] }], legs: [[-34, 12], [24, 38, 24]] },
    { from: 98, face: 98, pitch: 2, twist: -6, arms: [HANG, { upper: [-12, -8], fore: [-30, -5] }], legs: [[-16, 10], [4, 18]] },
  ],
  kick: [
    { from: 98, face: 98, pitch: 6, lean: 6, twist: -10, arms: WINGS, legs: [[-24, 12], [30, 78, 40]] },
    { from: 98, face: 104, pitch: 10, lean: 6, twist: -24, arms: WINGS, legs: [[-14, 10], [52, 128, 70]] },
    { from: 98, face: 104, pitch: 2, lean: 2, twist: -6, arms: WINGS, legs: [[-6, 10], [4, 84, 40]] },
    { from: 98, face: 110, pitch: -8, lean: -4, twist: 16, arms: THROWN, legs: [[2, 12], [-46, -34, -34]] },
    { from: 98, face: 110, pitch: -14, lean: -8, twist: 26, arms: THROWN, legs: [[6, 14], [-78, -70, -66]] },
    { from: 98, face: 110, pitch: -16, lean: -8, twist: 26, arms: THROWN, legs: [[6, 14], [-92, -80, -76]] },
    { from: 98, face: 104, pitch: -4, lean: 0, twist: 8, arms: WINGS, legs: [[0, 12], [-46, 8, -10]] },
    { from: 98, face: 98, pitch: 2, arms: [HANG, HANG], legs: [[-14, 10], [-6, 14]] },
  ],
};

function clenchFists(rig, pose, bodyRig) {
  const hands = bodyRig.arms.map((arm) => arm.hand);
  retarget(pose, poseAt(rig, 86), bodyRig.parents.map((parent, bone) => (hands.includes(parent) ? parent : bone)));
}

function crowdPoses(rig, clip) {
  const bodyRig = mapSkeleton(rig);
  return crowdMoves[clip].map((step) => {
    const pose = shove({ rig, bodyRig, posed: true }, step);
    if (clip === "punch") clenchFists(rig, pose, bodyRig);
    if (!pose.every(Number.isFinite)) throw Error("Bad " + clip);
    ground(rig, pose, true);
    return { clip, pose, idx: step.face, yaw: 0 };
  });
}

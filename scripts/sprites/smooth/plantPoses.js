const plantSteps = [
  { lean: 22, chin: -25, arms: [[62, -50], [118, 20]], legs: [[-8, 10, 10], [14, 44, 50]] },
  { lean: 58, chin: -32, arms: [[118, -30], [132, -40]], legs: [[6, 30, 50], [-4, 12, 40]] },
  { lean: 98, chin: -8, arms: [[128, -20], [120, -10]], legs: [[14, 40, 70], [4, 22, 60]] },
  { lean: 140, chin: -46, arms: [[84, 30], [92, 38]], legs: [[26, 52, 80], [8, 20, 60]] },
  { lean: 150, chin: -56, arms: [[78, 34], [88, 30]], legs: [[44, 84, 70], [-22, -6, 40]] },
  { lean: 150, chin: -56, arms: [[88, 30], [78, 34]], legs: [[-22, -6, 40], [44, 84, 70]] },
  { lean: 118, chin: -24, arms: [[92, 10], [98, 14]], legs: [[20, 48, 80], [6, 30, 70]] },
  { lean: 93, chin: 0, arms: [[104, -8], [112, -12]], legs: [[2, 10, 66], [0, 4, 62]] },
];

function planted(rig, bodyRig, step) {
  const pose = poseAt(rig, 0), base = pose.slice();
  fit(pose, [0], origin, origin, axes(0, 0, 0));
  fit(pose, [1], origin, origin, axes(-4, 0, 0));
  fit(pose, [2], point(pose, 1, bodyRig.neck), bodyRig.neck, axes(step.chin, 0, 0));
  for (const side of [0, 1]) {
    const out = bodyRig.hips[side][0] < 0 ? -1 : 1;
    const leg = bodyRig.legs[side], hip = bodyRig.hips[side], ankle = bodyRig.ankles[side], knee = mul(add(hip, ankle), 0.5);
    const [thigh, shin, foot] = step.legs[side];
    fit(pose, [leg], point(pose, 0, hip), hip, axes(thigh, out * -9, 0));
    fit(pose, [leg + 1], point(pose, leg, knee), knee, axes(shin, out * -9, 0));
    fit(pose, [leg + 2], point(pose, leg + 1, ankle), ankle, axes(foot, 0, 0));
    const a = bodyRig.arms[side], wing = a.shoulder[0] < 0 ? -1 : 1, [spread, swing] = step.arms[side];
    fit(pose, [a.upper], point(pose, 1, a.shoulder), a.shoulder, axes(swing, wing * -spread, 0));
    fit(pose, [a.forearm], point(pose, a.upper, a.elbow), a.elbow, axes(swing, wing * -(spread + 14), 0));
    fit(pose, [a.hand], point(pose, a.forearm, a.wrist), a.wrist, axes(swing, wing * -(spread + 14), 0));
  }
  retarget(pose, base, bodyRig.parents);
  rotate(pose, bodyRig.all, origin, X, step.lean);
  ground(rig, pose, true);
  if (!pose.every(Number.isFinite)) throw Error("Bad face plant");
  return pose;
}

function plantPoses(rig) {
  const bodyRig = mapSkeleton(rig);
  if (!bodyRig.standard) return [];
  const poses = plantSteps.map((step) => planted(rig, bodyRig, step));
  const faceAt = (pose) => point(pose, 1, bodyRig.neck)[1];
  const rest = faceAt(poses.at(-1));
  return poses.map((pose, n) => {
    const shift = n < 2 ? 0 : rest - faceAt(pose);
    for (let k = 13; k < pose.length; k += 16) pose[k] += shift;
    return { clip: "plant", pose, idx: 104, yaw: 0 };
  });
}

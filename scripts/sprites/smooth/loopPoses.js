const STEPS = 32;
function loopPoses(rig) {
  const b = mapSkeleton(rig);
  if (!b.standard) throw Error("not standard");
  const out = [];
  for (let n = 0; n < STEPS; n++) {
    const phi = (n * 360) / STEPS;
    const pose = poseAt(rig, 0), base = pose.slice();
    fit(pose, [0], [0, 0, 0], [0, 0, 0], axes(0, 0, 0));
    fit(pose, [1], [0, 0, 0], [0, 0, 0], axes(-8, 0, 0));
    fit(pose, [2], point(pose, 1, b.neck), b.neck, axes(-42, 0, 0));
    for (const side of [0, 1]) {
      const sign = side ? 1 : -1, leg = b.legs[side], hip = b.hips[side], ank = b.ankles[side], knee = mul(add(hip, ank), 0.5);
      fit(pose, [leg], point(pose, 0, hip), hip, axes(side ? 6 : 16, sign * -7, 0));
      fit(pose, [leg + 1], point(pose, leg, knee), knee, axes(side ? 22 : 52, sign * -7, 0));
      fit(pose, [leg + 2], point(pose, leg + 1, ank), ank, axes(side ? 62 : 92, 0, 0));
      const a = b.arms[side];
      fit(pose, [a.upper], point(pose, 1, a.shoulder), a.shoulder, axes(0, sign * -98, 0));
      fit(pose, [a.forearm], point(pose, a.upper, a.elbow), a.elbow, axes(0, sign * -112, 0));
      fit(pose, [a.hand], point(pose, a.forearm, a.wrist), a.wrist, axes(0, sign * -112, 0));
    }
    retarget(pose, base, b.parents);
    rotate(pose, b.all, [0, 0, 14], X, phi);
    for (let k = 14; k < pose.length; k += 16) pose[k] += 70;
    if (!pose.every(Number.isFinite)) throw Error("bad pose");
    out.push({ clip: "loop", pose, idx: 210, yaw: 0 });
  }
  return out;
}

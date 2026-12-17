const add = (a, b) => a.map((x, j) => x + b[j]);
const sub = (a, b) => a.map((x, j) => x - b[j]);
const mul = (v, s) => v.map((x) => x * s);
const dot = (a, b) => a.reduce((s, x, i) => s + x * b[i], 0);
const length3 = (a) => Math.hypot(...a);
const unit = (a) => mul(a, 1 / length3(a));
const cross = ([x, y, z], [u, v, w]) => [y * w - z * v, z * u - x * w, x * v - y * u];
const col = (pose, i, j) => Array.from(pose.slice(16 * i + j * 4, 16 * i + j * 4 + 3));
const vector = (pose, i, p) => p.reduce((v, s, k) => add(v, mul(col(pose, i, k), s)), [0, 0, 0]);
const point = (pose, i, p) => add(col(pose, i, 3), vector(pose, i, p));
const basis = [0, 1, 2];

function sharedPivot(rig, a, b) {
  const rows = [];
  for (let j = 0; j < rig.meta.frames; j += 3) {
    const f = rig.frames.subarray(j * rig.mc, (j + 1) * rig.mc);
    for (let row = 0; row < 3; row++) rows.push([0, 1, 2, 3].map((k) => f[16 * a + k * 4 + row] - f[16 * b + k * 4 + row]));
  }
  const [u, v, w] = basis.map((i) => basis.map((j) => rows.reduce((s, p) => s + p[i] * p[j], 0)));
  const d = basis.map((i) => -rows.reduce((s, p) => s + p[i] * p[3], 0));
  return mul([dot(d, cross(v, w)), dot(u, cross(d, w)), dot(u, cross(v, d))], 1 / dot(u, cross(v, w)));
}

function rotate(pose, bones, p, axis, degrees) {
  const u = unit(axis),
    a = (degrees * Math.PI) / 180,
    c = Math.cos(a),
    s = Math.sin(a);
  function turn(v) {
    return add(add(mul(v, c), mul(cross(u, v), s)), mul(u, dot(u, v) * (1 - c)));
  }
  for (const i of bones) {
    for (const j of basis) pose.set(turn(col(pose, i, j)), i * 16 + j * 4);
    pose.set(add(turn(sub(col(pose, i, 3), p)), p), i * 16 + 12);
  }
}
const range = (start, end) => Array.from({ length: end - start }, (_, i) => start + i);

const X = [1, 0, 0],
  Y = [0, 1, 0],
  Z = [0, 0, 1];
const clamp = (x) => Math.min(1, Math.max(0, x));
const ramp = (t, a, b) => clamp((t - a) / (b - a));

function ease(t, a, b) {
  const x = ramp(t, a, b);
  return x * x * (3 - 2 * x);
}
const poseAt = (rig, i) => rig.frames.slice(rig.mc * i, rig.mc * (i + 1));
const SMALL = 1,
  LARGE = 2;

const swingKeys = [10, 13, 16, 19, 22];
const referenceLeg = [82, 52, 146];

function pickArm(rig, shoulders, side) {
  for (const { k, s } of shoulders.filter((b) => b.s[0] * side > 0)) {
    for (let f = k + 1; f <= Math.min(k + 3, rig.meta.bones - 2); f++) {
      const e = sharedPivot(rig, k, f);
      if (!(Math.abs(e[0] - s[0]) < 0.2 && Math.abs(e[1]) < 0.2 && e[2] < s[2] - 5)) continue;
      const w = sharedPivot(rig, f, f + 1);
      const wrist =
        w.every(Number.isFinite) && Math.abs(w[0] - s[0]) < 1 && w[2] < e[2] - 3 ? w : [s[0], 0, e[2] - 0.9 * (s[2] - e[2])];
      return { upper: k, shoulder: s, elbow: e, wrist, forearm: f, hand: f + 1 };
    }
  }
}

function skeleton(rig) {
  const ids = range(3, rig.meta.bones);
  const legs = ids.filter((i) => {
    const [x, y, z] = sharedPivot(rig, 0, i);
    if (!(Math.abs(x) > 2 && Math.abs(y) < 0.05 && Math.abs(z) < 18 && i + 2 < rig.meta.bones)) return false;
    const ankle = sharedPivot(rig, i + 1, i + 2);
    return Math.abs(x - ankle[0]) < 1 && Math.abs(ankle[1]) < 1 && ankle[2] < z - 12;
  });
  const shoulders = ids
    .map((k) => ({ k, s: sharedPivot(rig, 1, k) }))
    .filter(({ s }) => Math.abs(s[1]) < 0.05 && s[2] > 8 && Math.abs(s[0]) > 4);
  const arms = [-1, 1].map((side) => pickArm(rig, shoulders, side));
  return { legs, arms };
}

function lower(pose, bodyRig, drop) {
  for (let side of [0, 1]) {
    const i = bodyRig.legs[side],
      hip = point(pose, i, bodyRig.hips[side]),
      ank = point(pose, i + 1, bodyRig.ankles[side]);

    const knee = point(pose, i, mul(add(bodyRig.hips[side], bodyRig.ankles[side]), 0.5));
    const leg = sub(ank, hip),
      bone = sub(knee, hip),
      goal = add(leg, [0, 0, drop]);
    const axis = unit(cross(leg, [0, -1, 0]));
    const phi = Math.atan2(dot(axis, cross(leg, bone)), dot(leg, bone));
    const theta = Math.acos(clamp(length3(goal) / (2 * length3(bone))));
    const bend = ((theta - phi) * 180) / Math.PI;
    const tilt = (Math.atan2(dot(axis, cross(leg, goal)), dot(leg, goal)) * 180) / Math.PI;
    rotate(pose, [i, i + 1], hip, axis, bend + tilt);
    rotate(pose, [i + 1], point(pose, i, mul(add(bodyRig.hips[side], bodyRig.ankles[side]), 0.5)), axis, -2 * bend);
  }
  for (let i = 0; i < pose.length / 16; i++) if (!bodyRig.legs.includes(i - 2)) pose[16 * i + 14] -= drop;
}
const drops = [
  [45, 47, -16, 6, 37, 90, 13, -20, 61, 82],
  [99, 57, -23, 14, 49, 102, 7, 8, 72, 81],
  [141, 63, -25, 19, 59, 115, 1, 38, 32, 76],
  [184, 71, -23, 22, 66, 122, 0, 54, 18, 65],
  [225, 77, -17, 18, 69, 125, 0, 69, 20, 52],
  [265, 87, -12, 7, 77, 124, 0, 85, 14, 33],
  [308, 82, -19, 10, 86, 116, 0, 93, 12, 39],
  [402, 90, -12, 4, 83, 94, 0, 82, 13, 32],
];
const mix = (a, b, t) => a + (b - a) * t;

function blendAxes(a, b, f) {
  const x = unit(add(mul(a[0], 1 - f), mul(b[0], f)));
  const y = add(mul(a[1], 1 - f), mul(b[1], f));
  const z = unit(cross(x, y));
  return [x, cross(z, x), z];
}

function axes(x, y, z) {
  const [a, b, c] = [x, y, z].map((angle) => (angle * Math.PI) / 180);
  const [s, t, u] = [a, b, c].map(Math.sin),
    [v, w, q] = [a, b, c].map(Math.cos);
  return [
    [q * w, u * w, -t],
    [q * t * s - v * u, u * t * s + q * v, s * w],
    [q * t * v + s * u, u * t * v - s * q, v * w],
  ];
}
const origin = [0, 0, 0];

function attach(rig, active) {
  const {
    meta: { bones, stride },
    mesh,
  } = rig;
  const sums = range(0, bones).map(() => [0, 0, 0, 0]);
  for (let q = 0; q < mesh.length; q += stride)
    for (let j = 6; j < (stride === 14 ? 10 : 14); j += 2) {
      const k = mesh[q + j],
        w = mesh[q + j + 1];
      if (!w) continue;
      for (let n = 0; n < 3; n++) sums[k][n] += w * mesh[q + n];
      sums[k][3] += w;
    }
  const samples = [0, 78, 83, 89, 101, 110, 129, 148, 220].map((i) => poseAt(rig, i));
  return sums.map(([x, y, z, w], i) => {
    if (active.includes(i)) return i;
    if (!w) return 0;
    const p = mul([x, y, z], 1 / w);
    const err = (k) => samples.reduce((s, pose) => s + length3(sub(point(pose, i, p), point(pose, k, p))), 0);
    return active.map((k) => [k, err(k)]).sort((a, b) => a[1] - b[1])[0][0];
  });
}

function retarget(pose, base, parents) {
  for (let i = 0; i < parents.length; i++) {
    const k = parents[i];
    if (k === i) continue;
    const shift = (v) =>
      vector(
        pose,
        k,
        basis.map((j) => dot(v, col(base, k, j)))
      );
    for (let j of basis) pose.set(shift(col(base, i, j)), i * 16 + j * 4);
    pose.set(add(col(pose, k, 3), shift(sub(col(base, i, 3), col(base, k, 3)))), i * 16 + 12);
  }
}

function bodySize(length) {
  if (length < 60) return SMALL;
  if (length > 115) return LARGE;
  return 0;
}

function mapSkeleton(rig) {
  const { legs, arms } = rig.meta.stride === 14 ? skeleton(rig) : { legs: [], arms: [] };
  const all = range(0, rig.meta.bones);
  const neck = sharedPivot(rig, 1, 2);
  const standard = legs.length === 2 && arms.length === 2 && arms.every(Boolean);
  const ankles = legs.map((i) => sharedPivot(rig, i + 1, i + 2)),
    hips = legs.map((i) => sharedPivot(rig, 0, i));
  const legLength = standard ? -ankles[0][2] : rig.meta.hz || rig.meta.grain * 85;
  const size = bodySize(legLength);
  const anchors = standard
    ? [0, 1, 2, ...legs.flatMap((i) => [i, i + 1, i + 2]), ...arms.flatMap(({ upper, forearm, hand }) => [upper, forearm, hand])]
    : [0];
  const parents = attach(rig, anchors);
  const body = anchors.filter((i) => i > 0 && !legs.some((l) => i >= l && i < l + 3));
  const pivot = rig.meta.stride === 20 ? sharedPivot(rig, 0, 1) : [0, 0, 0];
  return { legs, arms, standard, all, size, neck, legLength, parents, body, pivot, ankles, hips };
}

function dip(pose, bodyRig, d) {
  const { size, arms } = bodyRig;
  if (!bodyRig.standard) {
    const p = point(pose, 0, bodyRig.pivot);
    rotate(pose, bodyRig.all, p, X, 18 * d);
    rotate(pose, bodyRig.all, p, Y, -21 * d);
    return;
  }
  const base = pose.slice();
  lower(pose, bodyRig, ([22, 15, 28][size] * d * bodyRig.legLength) / referenceLeg[size]);
  const p = col(pose, 0, 3);
  rotate(pose, bodyRig.body, p, X, [30, 34, 17][size] * d);
  rotate(pose, bodyRig.body, p, Y, [-29, -28, -27][size] * d);
  rotate(pose, bodyRig.body, p, Z, [-23, -27, -18][size] * d);
  const { upper: k, forearm: f, hand: h, shoulder: s } = arms[size === SMALL ? 0 : 1];
  rotate(pose, [k, f, h], point(pose, k, s), X, 12 * d);
  rotate(pose, [2], point(pose, 1, bodyRig.neck), X, -9 * d);
  retarget(pose, base, bodyRig.parents);
}

function punch({ rig, pose, bodyRig }, t) {
  if (!bodyRig.standard) return;
  const { size, arms } = bodyRig,
    base = pose.slice();
  const i = swingKeys.indexOf(t);
  const extend = [0.54, 0.96, 1, 0.86, 0.44][i];
  const hand = size === SMALL ? 0 : 1;
  for (const [side, { upper: k, forearm: f, hand: h, shoulder: s, elbow: e, wrist: w }] of arms.entries()) {
    const sign = side ? 1 : -1;
    const swinging = hand === side;
    function aim(bone, parent, p, pitch, yaw) {
      const a = axes(pitch, 0, yaw);
      fit(
        pose,
        [bone],
        point(pose, parent, p),
        p,
        blendAxes(
          basis.map((j) => col(base, bone, j)),
          a,
          extend
        )
      );
    }
    const pitch = swinging ? [-76, -95, -85, -65, -46][i] + (size === LARGE ? 11 : 0) : 32;
    const yaw = swinging ? [18, -9, -28, -42, -37][i] * sign : 0;
    aim(k, 1, s, pitch, yaw);
    const straight = swinging ? pitch - [45, 1, -1, 2, 29][i] : -33;
    aim(f, k, e, straight, yaw - sign * 17);
    aim(h, f, w, straight, yaw - sign * 20);
  }
  const clenched = poseAt(rig, 86);
  retarget(pose, base, bodyRig.parents);
  const fists = bodyRig.parents.map((p, i) => (arms.some((a) => a.hand === p) ? p : i));
  retarget(pose, clenched, fists);
}

function fallAngles(bodyRig, i) {
  let [time, pitch, roll, chin, knee, shin, , lead, flex] = drops[i];
  if (bodyRig.size === SMALL) {
    pitch -= [0, 0, 0, 0, 2, 7, 5, 12][i];
    chin += [0, 1, 1, 0, 2, 2, 3, 7][i];
    if (i === 7) {
      knee = 76;
      shin = 87;
      lead = 77;
      flex = 10;
    }
  }
  if (bodyRig.size === LARGE) {
    pitch -= [0, 1, 1, 2, 2, 4, 4, 8][i];
    chin += [0, 2, 0, 0, 1, 2, 2, 2][i];
    if (i === 7) {
      knee = 68;
      shin = 80;
      lead = 68;
      flex = 12;
    }
  }
  return { time, pitch, roll, chin, knee, shin, lead, flex };
}

function pelvisAt(bodyRig, i) {
  const heights = [
    [82, 81, 76, 65, 52, 33, 39, 32],
    [55, 58, 58, 50, 37, 17, 29, 16],
    [135, 132, 121, 103, 87, 62, 70, 54],
  ];
  return [0, 0, (heights[bodyRig.size][i] * bodyRig.legLength) / referenceLeg[bodyRig.size]];
}
function chest(lean, twist) {
  const [x, y, z] = axes(lean, 0, 0);
  const c = Math.cos((twist * Math.PI) / 180),
    s = Math.sin((twist * Math.PI) / 180);
  return [add(mul(x, c), mul(y, s)), sub(mul(y, c), mul(x, s)), z];
}

function foldLeg({ pose, bodyRig, join }, side, { time, knee, shin, lead, flex }) {
  const tip = ease(time, 28, 240);
  const sign = side ? 1 : -1;
  const a = bodyRig.legs[side];
  const hip = bodyRig.hips[side],
    midpoint = mul(add(hip, bodyRig.ankles[side]), 0.5);
  const thigh = side ? lead : knee;
  const lower = side ? lead + flex : shin;
  const spread = (side ? 6 : 14) * tip;
  const yaw = side ? -spread : spread;
  const amount = side ? ease(time, 23, 111) : ease(time, 23, 170);
  join([a], point(pose, 0, hip), hip, axes(thigh, 0, yaw), amount);
  join([a + 1], point(pose, a, midpoint), midpoint, axes(lower, 0, yaw - sign * 6), amount);
  const footAngle = side ? mix(28, 154, ease(time, 50, 175)) : mix(117, 159, tip);
  join(
    [a + 2],
    point(pose, a + 1, bodyRig.ankles[side]),
    bodyRig.ankles[side],
    axes(footAngle, sign * 8, yaw - sign * 27),
    amount
  );
}

function brace({ pose, bodyRig, join }, side, { time, i }) {
  const sign = side ? 1 : -1;
  const ground = ease(time, 190, 268);
  const lunge = ease(time, 10, 170);
  const { upper: arm, forearm, shoulder, elbow, wrist } = bodyRig.arms[side];
  const raise = side ? lunge : ease(time, 8, 136);
  const braced = side ? mix(-62, -77, ground) : mix(-38, -60, ground);
  const rotation = side ? mix(47, 64, ground) : mix(-44, -57, ground);
  join([arm], point(pose, 1, shoulder), shoulder, axes(braced, 0, rotation), raise);
  let low = side ? mix(-33, -84, ground) : mix(-41, -79, ground);
  if (bodyRig.size === LARGE) low -= side ? [0, 5, 9, 20, 12, -2, -3, -1][i] : [0, 0, 0, -1, -1, -5, -4, 0][i];
  if (bodyRig.size === SMALL) low += side ? [0, 0, 0, 0, 3, 6, 6, 9][i] : [0, 0, 0, 0, 0, 7, 6, 10][i];
  const bend = side ? mix(2, -16, ground) : mix(-18, 6, ground);
  join([forearm], point(pose, arm, elbow), elbow, axes(low, 0, bend), raise);
  const hand = forearm + 1;
  join([hand], point(pose, forearm, wrist), wrist, axes(low - ground * 4, sign * 38, bend - sign * 8), raise);
}

function fall(rig, bodyRig, i) {
  const base = poseAt(rig, 83);
  dip(base, bodyRig, 0.15);
  const pose = base.slice();
  if (!bodyRig.standard) {
    const pivot = point(pose, 0, bodyRig.pivot);
    const u = [12, 21, 32, 45, 57, 79, 71, 81][i];
    rotate(pose, bodyRig.all, pivot, X, u);
    rotate(pose, bodyRig.all, pivot, Y, -0.25 * u);
    for (const k of bodyRig.all) pose[k * 16 + 14] -= pivot[2];
    return pose;
  }

  const angles = fallAngles(bodyRig, i);
  const { time, pitch, roll, chin, knee, lead } = angles;
  function join(ids, anchor, rest, frame, f) {
    const k = ids[0];
    const aligned = blendAxes(
      basis.map((j) => col(base, k, j)),
      frame,
      f
    );
    fit(pose, ids, anchor, rest, aligned);
  }

  const tip = ease(time, 28, 240);
  const tuck = ease(time, 0, 115);
  const pelvis = pelvisAt(bodyRig, i);
  const hips = blendAxes(
    basis.map((j) => col(base, 0, j)),
    axes((knee + lead) / 2, 0, 0),
    tuck
  );
  fit(pose, [0], pelvis, origin, hips);
  join([1], pelvis, origin, chest(pitch, roll), ease(time, -40, 77));
  join(
    [2],
    point(pose, 1, bodyRig.neck),
    bodyRig.neck,
    chest(pitch - chin, roll - [33, 47, 40][bodyRig.size] * tip),
    ease(time, -45, 72)
  );

  for (const side of [0, 1]) {
    foldLeg({ pose, bodyRig, join }, side, angles);
    brace({ pose, bodyRig, join }, side, { time, i });
  }
  retarget(pose, base, bodyRig.parents);
  return pose;
}

function fit(pose, ids, place, j, frame) {
  for (const i of ids) {
    for (let k = 0; k < 3; k++) pose.set(frame[k], i * 16 + k * 4);
    pose.set(sub(place, vector(pose, i, j)), i * 16 + 12);
  }
}

function ground(rig, pose, prone) {
  const {
    mesh,
    meta: { stride },
  } = rig;
  let min = Infinity;
  for (let k = 0; k < mesh.length; k += stride) {
    let z = 0;
    for (let n = 6; n < (stride === 14 ? 10 : 14); n += 2) {
      const b = mesh[k + n] * 16;
      z += mesh[k + n + 1] * (pose[b + 14] + pose[b + 2] * mesh[k] + pose[b + 6] * mesh[k + 1] + pose[b + 10] * mesh[k + 2]);
    }
    min = Math.min(min, z);
  }
  if (!Number.isFinite(min)) throw Error("Nonfinite ground");
  const lift = prone ? -min - 1 : Math.max(-min - 1, 0);
  for (let k = 14; k < pose.length; k += 16) pose[k] += lift;
}

function aimBone(pose, base, { bone, parent, p }, [pitch, yaw], amount = 1) {
  const frame = blendAxes(
    basis.map((j) => col(base, bone, j)),
    axes(pitch, 0, yaw),
    amount
  );
  fit(pose, [bone], point(pose, parent, p), p, frame);
}

function poseArm(pose, base, arm, a) {
  const { upper, forearm, hand, shoulder, elbow, wrist } = arm;
  aimBone(pose, base, { bone: upper, parent: 1, p: shoulder }, a.upper);
  aimBone(pose, base, { bone: forearm, parent: upper, p: elbow }, a.fore);
  aimBone(pose, base, { bone: hand, parent: forearm, p: wrist }, a.fore);
}

function poseLeg({ pose, base, bodyRig }, side, [thigh, shin, foot = 0]) {
  const i = bodyRig.legs[side],
    hip = bodyRig.hips[side],
    ankle = bodyRig.ankles[side];
  const knee = mul(add(hip, ankle), 0.5);
  const splay = Math.sign(hip[0]) * 8;
  aimBone(pose, base, { bone: i, parent: 0, p: hip }, [thigh, splay]);
  aimBone(pose, base, { bone: i + 1, parent: i, p: knee }, [shin, splay]);
  aimBone(pose, base, { bone: i + 2, parent: i + 1, p: ankle }, [foot, splay]);
}

const MAX_LEAN = 56;

function leanOf(pose, bodyRig) {
  const [, y, z] = sub(point(pose, 1, bodyRig.neck), col(pose, 0, 3));
  return (Math.atan2(-y, z) * 180) / Math.PI;
}

function spread(rig, pose, row) {
  const {
    mesh,
    meta: { stride },
  } = rig;
  const out = [];
  for (let k = 0; k < mesh.length; k += stride) {
    let v = 0;
    for (let n = 6; n < (stride === 14 ? 10 : 14); n += 2) {
      const b = mesh[k + n] * 16 + row;
      v += mesh[k + n + 1] * (pose[b + 12] + pose[b] * mesh[k] + pose[b + 4] * mesh[k + 1] + pose[b + 8] * mesh[k + 2]);
    }
    out.push(v);
  }
  return out.sort((a, b) => a - b);
}

function onOwnFeet(rig, bodyRig) {
  if (!bodyRig.standard || leanOf(poseAt(rig, 98), bodyRig) > 60) return false;
  const pose = poseAt(rig, 0);
  const floor = spread(rig, pose, 2)[0];
  const depth = spread(rig, pose, 1);
  const reach = (share) => (depth[Math.floor(share * depth.length)] - pose[13]) / bodyRig.legLength;
  const planted = bodyRig.legs.every((leg, side) => point(pose, leg + 1, bodyRig.ankles[side])[2] - floor < 0.5 * bodyRig.legLength);
  return planted && reach(0.9) < 0.64 && reach(0.1) > -2;
}

function shove({ rig, bodyRig, posed }, s) {
  const pose = poseAt(rig, s.from);
  const { pitch, lean = 0, twist = 0, head = 0, arms = [], legs } = s;
  if (!posed) {
    rotate(pose, bodyRig.all, point(pose, 0, bodyRig.pivot), X, 0.6 * (pitch + lean));
    return pose;
  }
  const base = pose.slice();
  const room = Math.max(0, MAX_LEAN - leanOf(pose, bodyRig));
  const held = pitch + lean > room ? room / (pitch + lean) : 1;
  for (const [side, a] of arms.entries()) poseArm(pose, base, bodyRig.arms[side], a);
  rotate(pose, [2], point(pose, 1, bodyRig.neck), X, head);
  const p = col(pose, 0, 3);
  rotate(pose, bodyRig.body, p, X, lean * held);
  rotate(pose, bodyRig.body, p, unit(col(pose, 1, 2)), twist);
  rotate(pose, [0, ...bodyRig.body], p, X, pitch * held);
  const left = bodyRig.hips[0][0] < 0 ? 0 : 1;
  poseLeg({ pose, base, bodyRig }, left, legs[0]);
  poseLeg({ pose, base, bodyRig }, 1 - left, legs[1]);
  retarget(pose, base, bodyRig.parents);
  return pose;
}

const TUCK = { upper: [-50, -35], fore: [-120, -80] };
const TRAIL = { upper: [40, -10], fore: [10, 0] };
const REACH = [
  { upper: [-60, -10], fore: [-75, 0] },
  { upper: [-60, 10], fore: [-75, 0] },
];
const FLAIL = [
  { upper: [-105, -65], fore: [-125, -45] },
  { upper: [-95, 70], fore: [-140, 50] },
];
const BALANCE = [
  { upper: [-55, -75], fore: [-40, -60] },
  { upper: [-55, 75], fore: [-40, 60] },
];
const DRIVE = [TRAIL, TUCK];
const STAND = [-15, 10];

const shoves = {
  barge: [
    { from: 98, face: 104, pitch: 8, lean: 4, twist: -30, legs: [[-38, 30], [-10, 45]] },
    { from: 98, face: 104, pitch: 14, lean: 6, twist: -5, head: -6, arms: DRIVE, legs: [[-55, 15], [20, 40, 25]] },
    { from: 98, face: 110, pitch: 16, lean: 8, twist: 24, head: -10, arms: DRIVE, legs: [[5, 25], [-35, 70, 30]] },
    { from: 98, face: 110, pitch: 18, lean: 8, twist: 44, head: -14, arms: DRIVE, legs: [[38, 52, 40], [-50, 10]] },
    { from: 98, face: 110, pitch: 21, lean: 10, twist: 50, head: -14, arms: DRIVE, legs: [[42, 48, 40], [-58, 18]] },
    { from: 98, face: 104, pitch: 10, lean: 4, twist: 18, head: -4, arms: DRIVE, legs: [[12, 35, 15], [-30, 12]] },
  ],
  stagger: [
    { from: 206, face: 210, pitch: -10, lean: -8, head: 20, arms: REACH, legs: [STAND, STAND] },
    { from: 206, face: 210, pitch: -18, lean: -10, head: 5, arms: FLAIL, legs: [[-30, -15], [25, 35, 15]] },
    { from: 206, face: 212, pitch: -22, lean: -12, arms: FLAIL, legs: [[10, 60, 30], [5, 10]] },
    { from: 206, face: 212, pitch: -14, lean: -6, arms: BALANCE, legs: [[28, 32, 10], [-28, -8]] },
    { from: 206, face: 210, pitch: 6, lean: 6, arms: BALANCE, legs: [[-30, 25], [-30, 25]] },
    { from: 206, face: 206, pitch: 0, legs: [STAND, STAND] },
  ],
};

function dodgePoses(rig) {
  const bodyRig = mapSkeleton(rig),
    poses = [];
  function save(clip, pose, idx, yaw = 0, last = false) {
    if (!pose.every(Number.isFinite)) throw Error("Bad " + clip);
    ground(rig, pose, last);
    poses.push({ clip, pose, idx, yaw });
  }
  for (const i of [2, 4, 6, 8, 10, 12]) {
    const pose = poseAt(rig, 77 + i);
    const low = ease(i, 0, 5) * (1 - ease(i, 7, 14));
    dip(pose, bodyRig, low * 0.94);
    save("dodge", pose, 77 + i, -16 * low);
  }
  for (const i of swingKeys) {
    const pose = poseAt(rig, 98 + i);
    punch({ rig, pose, bodyRig }, i);
    save("swing", pose, 98 + i);
  }
  for (let i = 0; i < 8; i++) save("spill", fall(rig, bodyRig, i), 226, -16 * ease(drops[i][0], 0, 220), i >= 5);
  const body = { rig, bodyRig, posed: onOwnFeet(rig, bodyRig) };
  for (const [clip, steps] of Object.entries(shoves)) for (const s of steps) save(clip, shove(body, s), s.face, 0, true);
  return poses;
}

import * as THREE from "three";
import * as CANNON from "cannon-es";
import type { DiceKind } from "./diceScene";
import { bipyramid } from "./bipyramid";

type Axis = 0 | 1 | 2;
type Vec3 = [number, number, number];
type Matrix3 = [Vec3, Vec3, Vec3];
type DieFrame = [number, number, number, number, number, number, number];
const AXES = [0, 1, 2] as const;

export const FACE_NORMALS: Vec3[] = [
  [1, 0, 0],
  [-1, 0, 0],
  [0, 1, 0],
  [0, -1, 0],
  [0, 0, 1],
  [0, 0, -1],
];
const LAYOUT = [1, 6, 2, 5, 3, 4];
const PERMUTATIONS: [Axis, Axis, Axis][] = [
  [0, 1, 2],
  [0, 2, 1],
  [1, 0, 2],
  [1, 2, 0],
  [2, 0, 1],
  [2, 1, 0],
];

function mapTriple<T, U>(
  values: readonly [T, T, T],
  map: (value: T) => U
): [U, U, U] {
  return [map(values[0]), map(values[1]), map(values[2])];
}

function rotation(permutation: [Axis, Axis, Axis], signs: number): Matrix3 {
  return mapTriple(AXES, (row) =>
    mapTriple(AXES, (column) => {
      if (column !== permutation[row]) return 0;
      return (signs >> row) & 1 ? -1 : 1;
    })
  );
}

function determinant(matrix: Matrix3): number {
  const [[a, b, c], [d, e, f], [g, h, i]] = matrix;
  return a * (e * i - f * h) - b * (d * i - f * g) + c * (d * h - e * g);
}

const ROTATIONS = PERMUTATIONS.flatMap((permutation) =>
  Array.from({ length: 8 }, (_, signs) => rotation(permutation, signs)).filter(
    (matrix) => determinant(matrix) === 1
  )
);

function rotatedLabel(matrix: Matrix3, normal: Vec3): number {
  const rotated = mapTriple(
    matrix,
    (row) => row[0] * normal[0] + row[1] * normal[1] + row[2] * normal[2]
  );
  const face = FACE_NORMALS.findIndex((candidate) =>
    candidate.every((value, axis) => value === rotated[axis])
  );
  const label = LAYOUT[face];
  if (label === undefined)
    throw new Error("Rotation does not match a die face");
  return label;
}

export function labelling(up: number, value: number): number[] {
  const options = ROTATIONS.map((matrix) =>
    FACE_NORMALS.map((normal) => rotatedLabel(matrix, normal))
  ).filter((labels) => labels[up] === value);
  const labels = options[Math.floor(Math.random() * options.length)];
  if (!labels)
    throw new Error(`Invalid D6 face/value: ${String(up)}/${String(value)}`);
  return labels;
}

export function normals(kind: DiceKind): Vec3[] {
  return bipyramid(kind)?.normals ?? FACE_NORMALS;
}

export function upFace(
  q: THREE.Quaternion,
  kind: DiceKind
): { face: number; dot: number } {
  let face = 0;
  let dot = -2;
  for (const [index, normal] of normals(kind).entries()) {
    const y = new THREE.Vector3(...normal).applyQuaternion(q).y;
    if (!(y > dot)) {
      continue;
    }

    dot = y;
    face = index;
  }
  return { face, dot };
}

export const TRAY = { w: 8, d: 4.4 };
const STEP = 1 / 120;

export interface DieImpact {
  frame: number;
  die: number;
  strength: number;
}

interface Throw {
  frames: DieFrame[][];
  impacts: DieImpact[];
  ups: number[];
}

interface Tray {
  world: CANNON.World;
  material: CANNON.Material;
}

function addWall(tray: Tray, position: Vec3, euler: Vec3): void {
  const body = new CANNON.Body({
    mass: 0,
    material: tray.material,
    shape: new CANNON.Plane(),
  });
  body.position.set(...position);
  body.quaternion.setFromEuler(...euler);
  tray.world.addBody(body);
}

function createTray(): Tray {
  const world = new CANNON.World({
    gravity: new CANNON.Vec3(0, -32, 0),
    allowSleep: true,
  });
  const material = new CANNON.Material();
  world.addContactMaterial(
    new CANNON.ContactMaterial(material, material, {
      friction: 0.25,
      restitution: 0.42,
    })
  );
  const tray = { world, material };
  addWall(tray, [0, 0, 0], [-Math.PI / 2, 0, 0]);
  addWall(tray, [-TRAY.w / 2, 0, 0], [0, Math.PI / 2, 0]);
  addWall(tray, [TRAY.w / 2, 0, 0], [0, -Math.PI / 2, 0]);
  addWall(tray, [0, 0, -TRAY.d / 2], [0, 0, 0]);
  addWall(tray, [0, 0, TRAY.d / 2], [0, Math.PI, 0]);
  return tray;
}

function dieShape(kind: DiceKind): CANNON.Shape {
  const solid = bipyramid(kind);
  if (!solid) return new CANNON.Box(new CANNON.Vec3(0.5, 0.5, 0.5));
  return new CANNON.ConvexPolyhedron({
    vertices: solid.vertices.map(
      (vertex) => new CANNON.Vec3(vertex.x, vertex.y, vertex.z)
    ),
    faces: solid.faces.map((face) => [...face]),
  });
}

function launchBody(body: CANNON.Body, index: number, count: number): void {
  body.position.set(
    -TRAY.w / 2 + 0.9,
    2.2 + index * 1.1,
    (index - (count - 1) / 2) * 1.3 + (Math.random() - 0.5)
  );
  body.velocity.set(
    6 + Math.random() * 4,
    -2 + Math.random() * 2,
    (Math.random() - 0.5) * 4
  );
  body.angularVelocity.set(
    (Math.random() - 0.5) * 30,
    (Math.random() - 0.5) * 30,
    (Math.random() - 0.5) * 30
  );
  body.quaternion.setFromEuler(
    Math.random() * 6.3,
    Math.random() * 6.3,
    Math.random() * 6.3
  );
}

function createDie(input: {
  tray: Tray;
  index: number;
  count: number;
  kind: DiceKind;
  onImpact: (speed: number) => void;
}): CANNON.Body {
  const body = new CANNON.Body({
    mass: 1,
    material: input.tray.material,
    shape: dieShape(input.kind),
    sleepSpeedLimit: 0.2,
    sleepTimeLimit: 0.25,
  });
  launchBody(body, input.index, input.count);
  body.addEventListener(
    "collide",
    (event: { contact: CANNON.ContactEquation }) => {
      const speed = Math.abs(event.contact.getImpactVelocityAlongNormal());
      if (speed > 1.5) input.onImpact(speed);
    }
  );
  input.tray.world.addBody(body);
  return body;
}

function frame(body: CANNON.Body): DieFrame {
  const { position: p, quaternion: q } = body;
  return [p.x, p.y, p.z, q.x, q.y, q.z, q.w];
}

function animatePhysics(
  world: CANNON.World,
  dice: CANNON.Body[],
  frames: DieFrame[][]
): void {
  for (let step = 0; step < 60 * 6 * 2; step++) {
    world.step(STEP);
    if (step % 2 === 0) frames.push(dice.map((die) => frame(die)));
    if (
      step > 60 &&
      dice.every((body) => body.sleepState === CANNON.Body.SLEEPING)
    )
      break;
  }
}

function settledFace(body: CANNON.Body, kind: DiceKind): number {
  const { x, y, z, w } = body.quaternion;
  const { face, dot } = upFace(new THREE.Quaternion(x, y, z, w), kind);
  return dot > 0.97 ? face : -1;
}

function attemptThrow(kinds: readonly DiceKind[]): Throw {
  const tray = createTray();
  const impacts: Throw["impacts"] = [];
  const frames: DieFrame[][] = [];
  const last = new Map<number, DieImpact>();
  const onImpact = (die: number, speed: number) => {
    const strength = Math.min(1, speed / 12);
    const previous = last.get(die);
    if (previous && frames.length - previous.frame < 2) {
      previous.strength = Math.max(previous.strength, strength);
      return;
    }
    const impact = { frame: frames.length, die, strength };
    last.set(die, impact);
    impacts.push(impact);
  };
  const count = kinds.length;
  const dice = kinds.map((kind, index) => ({
    kind,
    body: createDie({
      tray,
      index,
      count,
      kind,
      onImpact: (speed) => {
        onImpact(index, speed);
      },
    }),
  }));
  animatePhysics(tray.world, dice.map(({ body }) => body), frames);
  return { frames, impacts, ups: dice.map(({ body, kind }) => settledFace(body, kind)) };
}

export function simulate(kinds: readonly DiceKind[]): Throw {
  for (let attempt = 0; attempt < 12; attempt++) {
    const result = attemptThrow(kinds);
    if (result.ups.every((face) => face >= 0)) return result;
  }
  throw new Error("dice would not settle");
}

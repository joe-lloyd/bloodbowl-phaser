import * as THREE from "three";
import type { DiceKind } from "./diceScene";
import { bipyramid } from "./bipyramid";

type Axis = 0 | 1 | 2;
type Vec3 = [number, number, number];
type Matrix3 = [Vec3, Vec3, Vec3];
export type DieFrame = [number, number, number, number, number, number, number];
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

export interface DieImpact {
  frame: number;
  die: number;
  strength: number;
}

export interface Throw {
  frames: DieFrame[][];
  impacts: DieImpact[];
  ups: number[];
}

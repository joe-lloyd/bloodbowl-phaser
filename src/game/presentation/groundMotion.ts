import type { StadiumMeta } from "../../boundary/stadium";

type Anchor = readonly [x: number, y: number, z: number, scale: number];

const forge: readonly Anchor[] = [
  [-0.6, 24, 20.73, 1.21],
  [2.46, 24, 24.21, 1.28],
  [19.4, 24, 17.28, 1.21],
  [22.46, 24, 21.8, 1.28],
  [39.4, 24, 19.41, 1.21],
  [42.46, 24, 19.93, 1.28],
  [-16, -42.6, 17.26, 1.21],
  [-16, -39.54, 20.36, 1.28],
  [-16, -22.6, 19.99, 1.21],
  [-16, -19.54, 23.16, 1.28],
  [-16, -2.6, 20.34, 1.21],
  [-16, 0.46, 24.98, 1.28],
  [-17.58, 13.46, 22.51, 1.72],
  [-6.26, 24.78, 22.51, 1.72],
  [61, 16, 16.91, 2.26],
  [65, 17, 11.91, 1.63],
  [58, 19, 19.91, 1.64],
  [-8, -47, 16.91, 2.26],
  [-9, -43, 11.91, 1.63],
  [-11, -50, 19.91, 1.64],
  [-3.44, -31.81, 3.54, 0.9],
  [59.43, 2.52, 3.54, 0.9],
  [8, -43.7, 3.54, 0.9],
];

const keep: readonly Anchor[] = [
  [-4, 13.5, 9.84, 0.76],
  [3, 13.5, 7.05, 0.76],
  [10, 13.5, 7.95, 0.76],
  [17, 13.5, 9.03, 0.76],
  [24, 13.5, 7.61, 0.76],
  [31, 13.5, 8.53, 0.76],
  [38, 13.5, 9.66, 0.76],
  [45, 13.5, 8.06, 0.76],
  [52, 13.5, 7.88, 0.76],
  [59, 13.5, 9.73, 0.76],
  [-5.5, -46, 8.55, 0.76],
  [-5.5, -39, 9.45, 0.76],
  [-5.5, -32, 7.5, 0.76],
  [-5.5, -25, 9.13, 0.76],
  [-5.5, -18, 6.96, 0.76],
  [-5.5, -11, 8.85, 0.76],
  [-5.5, -4, 9.53, 0.76],
  [-5.5, 3, 7.87, 0.76],
];

type Pose = "cheer" | "scarf" | "fire" | "water";

export interface GroundSprite {
  pose: Pose;
  x: number;
  y: number;
  scale: number;
  offset: number;
}

const rows: Record<Pose, number> = { cheer: 0, scarf: 1, fire: 2, water: 3 };

export function groundFrame(sprite: GroundSprite, tick: number): number {
  const time = tick + sprite.offset;
  const row = rows[sprite.pose];
  if (sprite.pose === "fire") return row * 12 + time % 12;
  if (sprite.pose === "water") return row * 12 + Math.floor(time / 2) % 12;
  const beat = time % (35 + sprite.offset % 19);
  return row * 12 + (beat < 24 ? beat % 12 : 0);
}

type Place = (pose: Pose, point: Anchor) => void;

function terraces(place: Place) {
  for (const x of [0, 3, 10, 12, 19, 21, 29, 34, 41, 43, 50, 54, 57]) {
    place(x % 3 ? "cheer" : "scarf", [x, 12.63, 2.21, 0.94]);
    place("cheer", [x + 0.74, 13.86, 2.74, 0.91]);
  }
  for (const y of [-34, -32, -28, -24, -18, -14, -12, -9, -3, 0, 5, 8]) {
    place(y % 3 ? "scarf" : "cheer", [-4.6, y, 1.49, 0.92]);
  }
  for (const x of [49, 51, 56, 58]) place("cheer", [x, 4.7, 0.74, 0.91]);
}

function tribunal(place: Place) {
  for (let i = 0; i <= 8; i++) {
    place("fire", [-12.6 + i * 11, 21.79, 15.58, 1.36]);
    place("fire", [-21.79, -74.2 + i * 11, 15.58, 1.36]);
  }
  for (const side of [-1, 1]) {
    place("fire", [-14.19 + side * 4.85, 14.19 + side * 4.85, 8.82, 1.52]);
  }
  for (let i = 0; i < 16; i++) {
    const u = -7 + i * 5;
    place("cheer", [u, 13.2, 1.62, 0.94]);
    place("scarf", [-13.2, -u, 1.62, 0.94]);
    place("cheer", [-14.9, -u - 2, 2.51, 0.88]);
  }
}

function bystanders(place: Place, meta: StadiumMeta) {
  const w = meta.cols * meta.square_m;
  const h = meta.rows * meta.square_m;
  for (const t of [0.27, 0.74]) {
    place("scarf", [-3.34, -h * t, 0, 0.94]);
    place("cheer", [-3.35, -h * t - 2.1, 0, 0.94]);
  }
  place("cheer", [w - 4.4, 2.14, 0, 1]);
  place("scarf", [w - 6, 2.29, 0, 0.9]);
  if (meta.layout === "street") return;
  place("cheer", [w + 5.86, -h * 0.57, 0, 0.92]);
  place("scarf", [w + 5.56, -h * 0.57 - 2, 0, 0.9]);
  place("cheer", [-4.81, -h - 1.21, 0, 0.92]);
}

function tide(place: Place) {
  const openWater = [
    [1, 48], [4, 53], [10, 55], [13, 61], [19, 63], [21, 69], [25, 72],
    [16, 51], [19, 56], [24, 58], [27, 63], [30, 67], [36, 67],
    [22, 46], [29, 51], [32, 54], [38, 59], [40, 63], [44, 64],
    [32, 40], [36, 45], [38, 48], [41, 34], [45, 37], [47, 36],
    [12, 31], [15, 33], [17, 31], [11, 38], [65, 38], [68, 38],
  ] as const;
  for (const [x, y] of openWater) {
    place("water", [x, y, -1.12, 1 + (x % 5) * 0.26]);
    if (y > 46) place("water", [x + 2.5, y + 0.6, -1.12, 0.83]);
  }
}

function gutters(place: Place, name: string) {
  for (let i = 0; i < 15; i++) {
    place("water", [19 + i * 3, -63 - (i * 7) % 9, -1.73, 1.46]);
    place("water", [34 + i * 2.1, -70 - (i * 3) % 8, -1.73, 1.26]);
  }
  if (name !== "gutter-sewer") return;
  for (const x of [19.6, 53.2]) {
    for (const y of [-11.2, -30.8]) {
      place("water", [x - 3.2, y + 1.8, -1.56, 0.82]);
      place("water", [x + 1.8, y, -1.56, 1.07]);
      place("water", [x + 3.2, y - 1.8, -1.56, 0.78]);
    }
  }
}

function stadium(place: Place, name: string) {
  terraces(place);
  if (name === "forge") {
    for (const point of forge) place("fire", point);
  } else if (name === "keep") {
    for (const point of keep) place("fire", point);
  } else if (name === "bloom") {
    for (let x = -2; x < 8; x += 2) place("water", [x, -42, 0.14, 0.75]);
  }
}

function populate(place: Place, name: string, meta: StadiumMeta) {
  if (name === "deathbowl") tribunal(place);
  else if (meta.layout === "corners") stadium(place, name);
  else {
    bystanders(place, meta);
    if (name === "beach") tide(place);
    else if (name.startsWith("gutter-")) gutters(place, name);
  }
}

export function groundSprites(path: string, meta: StadiumMeta): GroundSprite[] {
  const name = path.replace(/\/(day|night)$/, "").split("/").at(-1);
  if (!name) return [];
  const sprites: GroundSprite[] = [];
  const { origin, px_per_unit: unit } = meta.sizes.lo;
  const project = unit / Math.SQRT2;
  populate((pose, [x, y, z, scale]) => {
    sprites.push({
      pose,
      x: origin[0] + (x + y) * project,
      y: origin[1] + (x - y) * project / 2 - z * unit * Math.sqrt(0.75),
      scale,
      offset: (sprites.length * 17) % 73,
    });
  }, name, meta);
  return sprites;
}

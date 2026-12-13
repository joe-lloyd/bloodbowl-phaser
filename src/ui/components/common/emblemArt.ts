import type { EmblemCharge, EmblemInk, EmblemPattern, EmblemShape, EmblemSize } from "../../../types/Emblem";
import type { TeamColors } from "../../../types/Team";
import { numToHex } from "../TeamManagement/TeamStatsOverview";

export function inkColor(ink: EmblemInk, colors: TeamColors): string {
  if (ink === "primary") return numToHex(colors.primary);
  if (ink === "secondary") return numToHex(colors.secondary);
  return numToHex(ink);
}

type Point = readonly [number, number];

export interface ChargePart {
  d: string;
  cut?: true;
  rotate?: number;
}

const round = (value: number) => Math.round(value * 100) / 100;

function poly(points: readonly Point[]): string {
  return `M${points.map(([x, y]) => `${String(round(x))} ${String(round(y))}`).join(" L")} Z`;
}

function rect([x, y]: Point, [width, height]: Point): string {
  return poly([[x, y], [x + width, y], [x + width, y + height], [x, y + height]]);
}

function circle(cx: number, cy: number, r: number): string {
  const [left, right] = [String(cx - r), String(cx + r)];
  return `M${left} ${String(cy)} A${String(r)} ${String(r)} 0 1 0 ${right} ${String(cy)} A${String(r)} ${String(r)} 0 1 0 ${left} ${String(cy)} Z`;
}

function star({ cy, points, inner }: { cy: number; points: number; inner: number }): string {
  const corners: Point[] = [];
  for (let index = 0; index < points * 2; index += 1) {
    const radius = index % 2 === 0 ? 50 : inner;
    const angle = (Math.PI * index) / points - Math.PI / 2;
    corners.push([50 + radius * Math.cos(angle), cy + radius * Math.sin(angle)]);
  }
  return poly(corners);
}

function band(from: Point, to: Point, width: number): string {
  const [dx, dy] = [to[0] - from[0], to[1] - from[1]];
  const length = Math.hypot(dx, dy);
  const [nx, ny] = [(-dy / length) * (width / 2), (dx / length) * (width / 2)];
  return poly([
    [from[0] + nx, from[1] + ny],
    [to[0] + nx, to[1] + ny],
    [to[0] - nx, to[1] - ny],
    [from[0] - nx, from[1] - ny],
  ]);
}

const solid = (d: string, rotate?: number): ChargePart => (rotate === undefined ? { d } : { d, rotate });
const cut = (d: string): ChargePart => ({ d, cut: true });

export const SHAPES: Record<EmblemShape, { d: string; centre: number }> = {
  heater: { d: "M6 6 H94 V56 C94 86 72 104 50 115 C28 104 6 86 6 56 Z", centre: 52 },
  round: { d: circle(50, 60, 46), centre: 60 },
  kite: { d: "M50 4 C78 4 94 18 94 40 C94 70 72 96 50 117 C28 96 6 70 6 40 C6 18 22 4 50 4 Z", centre: 48 },
  crowned: { d: "M6 6 L22 16 L36 6 L50 16 L64 6 L78 16 L94 6 V56 C94 86 72 104 50 115 C28 104 6 86 6 56 Z", centre: 56 },
  banner: { d: "M8 4 H92 V114 L50 96 L8 114 Z", centre: 50 },
  diamond: { d: "M50 3 L96 60 L50 117 L4 60 Z", centre: 60 },
  hexagon: { d: "M50 4 L94 30 V90 L50 116 L6 90 V30 Z", centre: 60 },
  square: { d: "M14 6 H86 Q94 6 94 14 V106 Q94 114 86 114 H14 Q6 114 6 106 V14 Q6 6 14 6 Z", centre: 60 },
};

const stripes = (count: number, across: "x" | "y") =>
  Array.from({ length: Math.floor(count / 2) }, (_, index) => {
    const step = (across === "x" ? 100 : 120) / count;
    const start = step * (index * 2 + 1);
    return across === "x" ? rect([start, 0], [step, 120]) : rect([0, start], [100, step]);
  });

const chequy = Array.from({ length: 30 }, (_, index) => [index % 5, Math.floor(index / 5)] as const)
  .filter(([column, row]) => (column + row) % 2 === 1)
  .map(([column, row]) => rect([column * 20, row * 20], [20, 20]));

export const PATTERNS: Record<Exclude<EmblemPattern, "bordure">, string[]> = {
  plain: [],
  "per-pale": [rect([50, 0], [50, 120])],
  "per-fess": [rect([0, 60], [100, 60])],
  "per-bend": [poly([[0, 0], [100, 120], [0, 120]])],
  quarterly: [rect([50, 0], [50, 60]), rect([0, 60], [50, 60])],
  chevron: [poly([[0, 110], [50, 60], [100, 110], [100, 84], [50, 34], [0, 84]])],
  chief: [rect([0, 0], [100, 36])],
  pale: [rect([36, 0], [28, 120])],
  fess: [rect([0, 46], [100, 28])],
  bend: [band([0, 0], [100, 120], 28)],
  cross: [rect([38, 0], [24, 120]), rect([0, 46], [100, 24])],
  saltire: [band([0, 0], [100, 120], 22), band([100, 0], [0, 120], 22)],
  paly: stripes(6, "x"),
  barry: stripes(8, "y"),
  chequy,
};

const AXE_RIGHT = [rect([46, 6], [8, 92]), "M54 8 C76 2 94 18 94 44 C80 36 66 38 54 50 Z", poly([[46, 16], [32, 23], [46, 30]])];
const AXE_LEFT = [rect([46, 6], [8, 92]), "M46 8 C24 2 6 18 6 44 C20 36 34 38 46 50 Z", poly([[54, 16], [68, 23], [54, 30]])];
const SWORD = [poly([[50, 0], [57, 12], [57, 62], [43, 62], [43, 12]]), rect([28, 62], [44, 8]), rect([46, 70], [8, 16]), circle(50, 90, 7)];
const BONE = [rect([45, 18], [10, 64]), circle(43, 16, 9), circle(57, 16, 9), circle(43, 84, 9), circle(57, 84, 9)];
const SLASH = (dx: number) => `M${String(34 + dx)} 6 C${String(48 + dx)} 30 ${String(52 + dx)} 62 ${String(40 + dx)} 96 C${String(60 + dx)} 68 ${String(60 + dx)} 34 ${String(34 + dx)} 6 Z`;

export const CHARGES: Record<Exclude<EmblemCharge, "none" | "letters">, ChargePart[]> = {
  skull: [
    solid(circle(50, 40, 30)),
    solid("M32 54 H68 V78 Q68 86 60 86 H40 Q32 86 32 78 Z"),
    cut(circle(38, 42, 8.5)),
    cut(circle(62, 42, 8.5)),
    cut(poly([[50, 52], [44.5, 62], [55.5, 62]])),
    cut(rect([40, 72], [3.5, 14])),
    cut(rect([48.25, 72], [3.5, 14])),
    cut(rect([56.5, 72], [3.5, 14])),
  ],
  ball: [
    solid("M8 50 C24 22 76 22 92 50 C76 78 24 78 8 50 Z", -25),
    solid(poly([[29, 33], [32, 20], [38, 30]]), -25),
    solid(poly([[46, 28], [50, 14], [54, 28]]), -25),
    solid(poly([[62, 30], [68, 20], [71, 33]]), -25),
    { ...cut(rect([28, 48], [44, 4])), rotate: -25 },
    ...[34, 43, 52, 61].map((x) => ({ ...cut(rect([x, 42], [3, 16])), rotate: -25 })),
  ],
  star: [solid(star({ cy: 54, points: 5, inner: 21 }))],
  bolt: [solid(poly([[60, 2], [20, 56], [46, 56], [34, 98], [80, 40], [54, 40], [70, 2]]))],
  crown: [
    solid(poly([[12, 78], [6, 30], [30, 52], [50, 18], [70, 52], [94, 30], [88, 78]])),
    solid(rect([12, 82], [76, 12])),
    solid(circle(6, 26, 6)),
    solid(circle(50, 14, 6)),
    solid(circle(94, 26, 6)),
    cut(circle(50, 62, 6)),
  ],
  axes: [...AXE_RIGHT.map((d) => solid(d, 28)), ...AXE_LEFT.map((d) => solid(d, -28))],
  swords: [...SWORD.map((d) => solid(d, 38)), ...SWORD.map((d) => solid(d, -38))],
  hammer: [
    solid(rect([45, 32], [10, 66]), -20),
    solid(poly([[14, 12], [20, 4], [80, 4], [86, 12], [86, 36], [80, 44], [20, 44], [14, 36]]), -20),
    { ...cut(rect([14, 22], [72, 4])), rotate: -20 },
  ],
  horns: [
    solid("M50 74 C30 74 10 62 6 16 C18 44 34 54 50 54 Z"),
    solid("M50 74 C70 74 90 62 94 16 C82 44 66 54 50 54 Z"),
    solid("M36 58 H64 V80 Q50 96 36 80 Z"),
    cut(circle(44, 70, 3)),
    cut(circle(56, 70, 3)),
  ],
  fangs: [
    solid("M12 10 H88 V22 Q50 32 12 22 Z"),
    solid("M26 20 C28 46 32 68 40 94 C46 66 46 42 44 24 Z"),
    solid("M74 20 C72 46 68 68 60 94 C54 66 54 42 56 24 Z"),
    solid(poly([[45, 26], [50, 44], [55, 26]])),
  ],
  claws: [solid(SLASH(-18)), solid(SLASH(0)), solid(SLASH(18))],
  flame: [
    solid("M50 2 C60 24 80 34 80 60 C80 82 66 98 50 98 C34 98 20 84 20 64 C20 46 32 38 36 22 C42 38 46 42 50 46 C54 30 52 16 50 2 Z"),
    cut("M50 56 C56 66 64 72 64 82 C64 92 58 96 50 96 C42 96 36 92 36 84 C36 76 42 72 44 64 C46 70 48 72 50 74 Z"),
  ],
  moon: [solid(circle(46, 52, 42)), cut(circle(64, 42, 36))],
  sun: [solid(star({ cy: 50, points: 12, inner: 34 })), cut(circle(50, 50, 24)), solid(circle(50, 50, 17))],
  eye: [solid("M4 50 Q50 4 96 50 Q50 96 4 50 Z"), cut(circle(50, 50, 21)), solid(circle(50, 50, 12))],
  helm: [
    solid("M16 62 C16 32 30 14 50 14 C70 14 84 32 84 62 V94 H64 V72 H36 V94 H16 Z"),
    solid(poly([[44, 16], [50, 0], [56, 16]])),
    cut(rect([24, 46], [52, 9])),
    solid(rect([46, 40], [8, 30])),
  ],
  tower: [
    solid(rect([26, 30], [48, 66])),
    solid(rect([22, 14], [14, 18])),
    solid(rect([43, 14], [14, 18])),
    solid(rect([64, 14], [14, 18])),
    cut("M41 96 V80 A9 9 0 0 1 59 80 V96 Z"),
    cut(rect([46, 44], [8, 14])),
  ],
  dice: [
    solid("M18 10 H82 Q90 10 90 18 V82 Q90 90 82 90 H18 Q10 90 10 82 V18 Q10 10 18 10 Z"),
    ...[[30, 30], [70, 30], [50, 50], [30, 70], [70, 70]].map(([x = 0, y = 0]) => cut(circle(x, y, 7.5))),
  ],
  bones: [...BONE.map((d) => solid(d, 45)), ...BONE.map((d) => solid(d, -45))],
  trophy: [
    solid("M28 8 H72 V30 C72 48 62 58 55 60 V76 H66 V88 H34 V76 H45 V60 C38 58 28 48 28 30 Z"),
    solid("M28 12 H18 Q10 12 10 24 Q10 38 28 44 V37 Q17 34 17 24 Q17 19 21 19 H28 Z"),
    solid("M72 12 H82 Q90 12 90 24 Q90 38 72 44 V37 Q83 34 83 24 Q83 19 79 19 H72 Z"),
    solid(rect([28, 88], [44, 8])),
  ],
};

export const CHARGE_SCALE: Record<EmblemSize, number> = { small: 0.4, medium: 0.54, large: 0.68 };

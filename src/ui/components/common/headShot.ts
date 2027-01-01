export interface HeadShot {
  readonly x: number;
  readonly y: number;
  readonly side: number;
}

const POINTED: ReadonlyMap<string, readonly [middle: number, top: number, side: number]> = new Map([
  ["albion_fen_beast", [0.49, 0.33, 0.48]],
  ["basilisk", [0.49, 0.44, 0.42]],
  ["beast_of_nurgle", [0.5, 0.48, 0.46]],
  ["beer_boar", [0.5, 0.4, 0.5]],
  ["bloodspawn", [0.5, 0.34, 0.44]],
  ["chameleon_skink", [0.49, 0.16, 0.5]],
  ["chaos_hound", [0.5, 0.36, 0.42]],
  ["daemonsmith_boar", [0.49, 0.36, 0.5]],
  ["dustgoblin_scorpion", [0.5, 0.42, 0.46]],
  ["elementalair_incarnate", [0.49, 0.22, 0.5]],
  ["elementalearth_incarnate", [0.52, 0.28, 0.46]],
  ["elementalfire_earth", [0.5, 0.2, 0.48]],
  ["elementalwater_incarnate", [0.5, 0.28, 0.44]],
  ["eonir_strider", [0.47, 0.12, 0.46]],
  ["ethereal_ghost", [0.47, 0.2, 0.46]],
  ["fungus_flinga", [0.47, 0.28, 0.44]],
  ["giant_spider", [0.5, 0.42, 0.46]],
  ["gigantic_spider", [0.5, 0.45, 0.46]],
  ["gnome_contraption", [0.5, 0.32, 0.5]],
  ["human_blitzer", [0.51, 0.18, 0.5]],
  ["kroxigor_ancient", [0.5, 0.25, 0.48]],
  ["lybaras_scorpion", [0.5, 0.46, 0.44]],
  ["manbiter", [0.5, 0.42, 0.48]],
  ["mangler_squig", [0.79, 0.35, 0.46]],
  ["old_world_alliance_human_blitzer", [0.51, 0.18, 0.5]],
  ["rotspawn", [0.51, 0.42, 0.42]],
  ["scarab_swarm", [0.5, 0.4, 0.4]],
  ["secret_giant_cave_squig", [0.47, 0.3, 0.5]],
  ["secret_skink_chameleon", [0.47, 0.2, 0.46]],
  ["spider_hatchling", [0.49, 0.44, 0.46]],
  ["tomb_scorpion", [0.5, 0.6, 0.36]],
  ["treemen_spite", [0.47, 0.14, 0.56]],
  ["treemen_treeman", [0.53, 0.24, 0.46]],
  ["tzeentchd_blue_horror", [0.57, 0.26, 0.46]],
  ["vargheist", [0.47, 0.4, 0.36]],
  ["willow_aspect", [0.5, 0.28, 0.42]],
  ["woodland_fox", [0.47, 0.36, 0.48]],
]);

const SOLID = 110;
const SHARE = 0.52;

interface Rows {
  readonly from: number;
  readonly to: number;
}

class Silhouette {
  private readonly pixels: Uint8ClampedArray;
  private readonly size: number;

  constructor(pixels: Uint8ClampedArray, size: number) {
    this.pixels = pixels;
    this.size = size;
  }

  columns(row: number, middle = this.size / 2, reach = this.size): number[] {
    const from = Math.max(0, Math.floor(middle - reach));
    const to = Math.min(this.size, Math.floor(middle + reach));
    return Array.from({ length: to - from }, (_, step) => from + step).filter(
      (column) => (this.pixels[(row * this.size + column) * 4 + 3] ?? 0) > SOLID
    );
  }

  rows(): Rows {
    const filled = Array.from({ length: this.size }, (_, row) => row).filter((row) => this.columns(row).length > 0);
    return { from: filled[0] ?? 0, to: (filled.at(-1) ?? this.size - 1) + 1 };
  }

  within({ from, to }: Rows, middle?: number, reach?: number): number[] {
    return Array.from({ length: Math.max(0, to - from) }, (_, step) => from + step).flatMap((row) => this.columns(row, middle, reach));
  }

  firstRow({ from, to }: Rows, wide: { middle: number; reach: number; least: number }): number {
    for (let row = from; row < to; row++)
      if (this.columns(row, wide.middle, wide.reach).length >= wide.least) return row;
    return from;
  }
}

const median = (values: readonly number[]): number => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)] ?? 0;
const mean = (values: readonly number[]): number => values.reduce((sum, value) => sum + value, 0) / Math.max(1, values.length);

export function findHead(pixels: Uint8ClampedArray, size: number): HeadShot {
  const body = new Silhouette(pixels, size);
  const { from, to } = body.rows();
  const tall = to - from;
  const middle = median(body.within({ from: Math.floor(from + 0.42 * tall), to: Math.floor(from + 0.72 * tall) }));
  const crest = body.firstRow({ from, to }, { middle, reach: 0.15 * tall, least: 0.07 * tall });
  const brow = body.firstRow({ from: crest, to: Math.min(to, Math.floor(crest + 0.3 * tall)) }, { middle, reach: 0.2 * tall, least: 0.17 * tall });
  const top = Math.max(crest, brow - 0.07 * tall);
  const centre = mean(body.within({ from: Math.floor(top), to: Math.floor(top + 0.24 * tall) }, middle, 0.26 * tall));
  const side = SHARE * tall;
  return { x: (centre - side / 2) / size, y: (top - 0.05 * tall) / size, side: side / size };
}

export function pointedHead(model: string): HeadShot | undefined {
  const pointed = POINTED.get(model);
  if (!pointed) return undefined;
  const [middle, top, side] = pointed;
  return { x: middle - side / 2, y: top, side };
}

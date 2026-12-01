import { appearanceOf } from "../../../game/names/playerIdentity";
import type { FinishedFrame } from "../../../game/presentation/layered/finish";
import type { PortraitFrames } from "../../../game/presentation/layered/layeredModels";
import { layeredArt } from "../../../game/presentation/layered/layeredModels";
import { modelFor } from "../../../game/presentation/playerArt";
import type { PlayerAppearance } from "../../../types/Player";
import { PlayerStatus } from "../../../types/Player";
import { playerValue, type Team } from "../../../types/Team";

export const LINEUP_SIZE = 7;
const RESOLUTION = 2;
export const CANVAS_WIDTH = 220 * RESOLUTION;
export const CANVAS_HEIGHT = 126 * RESOLUTION;
const MAX_SCALE = 0.72;

const SPOTS = [
  { x: 54, foot: 86, height: 80 },
  { x: 110, foot: 82, height: 76 },
  { x: 166, foot: 86, height: 80 },
  { x: 33, foot: 112, height: 91 },
  { x: 83, foot: 121, height: 100 },
  { x: 138, foot: 121, height: 100 },
  { x: 187, foot: 112, height: 91 },
] as const;

export interface LineupPick {
  readonly model: string;
  readonly appearance: PlayerAppearance | undefined;
}

export function lineupPicks(team: Team): LineupPick[] {
  const fit = team.players.filter(
    (player) =>
      player.status !== PlayerStatus.DEAD &&
      player.status !== PlayerStatus.REMOVED
  );
  return [...fit]
    .sort((a, b) => playerValue(b) - playerValue(a))
    .map((player) => ({
      model: modelFor(team.rosterName, player.positionName),
      appearance: appearanceOf(player, team.rosterName),
    }))
    .filter((pick) => layeredArt(pick.model) !== undefined)
    .slice(0, LINEUP_SIZE);
}

function figureHeight(figure: PortraitFrames): number {
  return Math.max(1, ...figure.frames.map((frame) => frame.height));
}

export function backToFront(
  figures: readonly PortraitFrames[]
): PortraitFrames[] {
  return [...figures].sort((a, b) => figureHeight(b) - figureHeight(a));
}

interface Stamp {
  readonly figure: PortraitFrames;
  readonly spot: (typeof SPOTS)[number];
  readonly frame: number;
}

interface Placed {
  readonly frame: FinishedFrame;
  readonly table: Uint8ClampedArray;
  readonly left: number;
  readonly scale: number;
}

function stampRow(image: ImageData, placed: Placed, row: { y: number; source: number }): void {
  const { frame, table, left, scale } = placed;
  const cols = Math.round(frame.width * scale);
  for (let col = 0; col < cols; col += 1) {
    const x = left + col;
    const value = frame.pixels[row.source + Math.floor(col / scale)] ?? -1;
    if (value < 0 || x < 0 || x >= image.width) continue;
    image.data.set(table.subarray(value * 4, value * 4 + 4), (row.y * image.width + x) * 4);
  }
}

function stamp(image: ImageData, { figure, spot, frame: index }: Stamp): void {
  const frame = figure.frames[index % figure.frames.length];
  const first = figure.frames[0];
  if (!frame || !first) return;
  const scale = Math.min(MAX_SCALE, spot.height / figureHeight(figure)) * RESOLUTION;
  const left = Math.round(spot.x * RESOLUTION + (frame.x - first.x - first.width / 2) * scale);
  const top = Math.round(spot.foot * RESOLUTION + (frame.y - first.y - first.height) * scale);
  const placed = { frame, table: figure.table, left, scale };
  for (let row = 0; row < Math.round(frame.height * scale); row += 1) {
    const y = top + row;
    if (y >= 0 && y < image.height) stampRow(image, placed, { y, source: Math.floor(row / scale) * frame.width });
  }
}

export function drawLineup(
  canvas: HTMLCanvasElement,
  figures: readonly PortraitFrames[],
  tick: number
): void {
  const context = canvas.getContext("2d");
  if (!context) return;
  const image = context.createImageData(CANVAS_WIDTH, CANVAS_HEIGHT);
  for (const [index, figure] of figures.entries()) {
    const spot = SPOTS[index];
    if (spot) stamp(image, { figure, spot, frame: tick + index * 3 });
  }
  context.putImageData(image, 0, 0);
}

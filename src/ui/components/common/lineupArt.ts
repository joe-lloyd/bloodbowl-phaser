import { appearanceOf } from "../../../game/names/playerIdentity";
import { layeredArt } from "../../../game/presentation/layered/layeredModels";
import { artPositionOf, modelFor } from "../../../game/presentation/playerArt";
import type { PlayerAppearance } from "../../../types/Player";
import { PlayerStatus } from "../../../types/Player";
import { playerValue, type Team } from "../../../types/Team";
import { lineupSpots } from "../../../game/presentation/lineupSpots";
import { drawSheetFrame, type PortraitSheet } from "./portraitSheet";

const LINEUP_SIZE = 7;
export const LINEUP_WIDTH = 220;
export const LINEUP_HEIGHT = 126;
const MAX_SCALE = 0.72;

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
      model: modelFor(player.artRoster ?? team.rosterName, artPositionOf(player)),
      appearance: appearanceOf(player, player.artRoster ?? team.rosterName),
    }))
    .filter((pick) => layeredArt(pick.model) !== undefined)
    .slice(0, LINEUP_SIZE);
}

function figureHeight(figure: PortraitSheet): number {
  return Math.max(1, figure.box.bottom - figure.box.top);
}

export function backToFront(figures: readonly PortraitSheet[]): PortraitSheet[] {
  return [...figures].sort((a, b) => figureHeight(b) - figureHeight(a));
}

export function drawLineup(canvas: HTMLCanvasElement, figures: readonly PortraitSheet[], frame: { model: string | undefined; tick: number }): void {
  const context = canvas.getContext("2d");
  if (!context) return;
  const spots = lineupSpots(frame.model);
  const ratio = canvas.width / LINEUP_WIDTH;
  context.clearRect(0, 0, canvas.width, canvas.height);
  for (const [index, figure] of figures.entries()) {
    const spot = spots[index];
    if (!spot) continue;
    const scale = Math.min(MAX_SCALE, spot.height / figureHeight(figure)) * ratio;
    const { box } = figure;
    const at = { x: spot.x * ratio - ((box.left + box.right) / 2) * scale, y: spot.foot * ratio - box.bottom * scale, scale };
    drawSheetFrame(context, figure, { index: frame.tick + index * 3, at });
  }
}

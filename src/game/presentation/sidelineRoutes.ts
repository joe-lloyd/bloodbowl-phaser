import { ISO } from "../elements/GridUtils";
import { detour, segmentClear, type Terrain } from "./pitchDetour";

export interface BoardPoint {
  x: number;
  y: number;
}

export type BoardProjection = (x: number, y: number) => BoardPoint;

export function carrierProjection(
  from: BoardPoint,
  to: BoardPoint
): BoardProjection {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const squash = ISO.gx.y / ISO.gx.x;
  const length = Math.hypot(dx, dy / squash);
  return (along, across) => ({
    x: (along * dx - (across * dy) / squash) / length,
    y: (along * dy + across * dx * squash) / length,
  });
}

function worldToBoard(
  point: BoardPoint,
  project: BoardProjection
): BoardPoint {
  const origin = project(0, 0);
  const u = (point.x - origin.x) / ISO.gx.x;
  const v = (point.y - origin.y) / ISO.gx.y;
  return { x: (u + v) / 2, y: (v - u) / 2 };
}

export interface SidelineExit {
  rows: number;
  project: BoardProjection;
  gateX?: number;
  terrain?: Terrain;
}

const WALL_SIDE_LANE = 0.2;

function straightCorners(
  player: BoardPoint,
  box: BoardPoint,
  exit: SidelineExit
): BoardPoint[] {
  const home = box.y < 0;
  const lane = home ? -0.5 : exit.rows + 0.5;
  const outside = { x: box.x, y: lane };
  if (exit.gateX === undefined) return [{ x: player.x, y: lane }, outside];
  const inside = home ? WALL_SIDE_LANE : exit.rows - WALL_SIDE_LANE;
  return [
    { x: player.x, y: inside },
    { x: exit.gateX, y: inside },
    { x: exit.gateX, y: lane },
    outside,
  ];
}

function exitCorners(
  player: BoardPoint,
  box: BoardPoint,
  exit: SidelineExit
): BoardPoint[] {
  const corners = straightCorners(player, box, exit);
  const { terrain } = exit;
  const onPitch = corners.slice(0, -2);
  const gate = onPitch.at(-1);
  if (!terrain || !gate) return corners;
  const clear = [player, ...onPitch].every((from, i, points) => {
    const to = points[i + 1];
    return !to || segmentClear(terrain, from, to);
  });
  if (clear) return corners;
  const around = detour(terrain, player, gate);
  return around ? [...around, ...corners.slice(-2)] : corners;
}

export function pitchExitRoute(
  from: BoardPoint,
  to: BoardPoint,
  exit: SidelineExit
): BoardPoint[] {
  const player = worldToBoard(from, exit.project);
  const box = worldToBoard(to, exit.project);
  const corners = exitCorners(player, box, exit).map(({ x, y }) =>
    exit.project(x, y)
  );
  return [from, ...corners, to].filter((point, i, points) => {
    const previous = points[i - 1];
    return (
      !previous || Math.hypot(point.x - previous.x, point.y - previous.y) > 0.01
    );
  });
}

export function walkingSteps(route: readonly BoardPoint[]): BoardPoint[] {
  return route.slice(1).flatMap((to, i) => {
    const from = route[i];
    if (!from) return [];
    const steps = Math.max(
      1,
      Math.ceil(Math.hypot(to.x - from.x, to.y - from.y) / 55)
    );
    return Array.from({ length: steps }, (_, step) => ({
      x: from.x + ((to.x - from.x) * (step + 1)) / steps,
      y: from.y + ((to.y - from.y) * (step + 1)) / steps,
    }));
  });
}

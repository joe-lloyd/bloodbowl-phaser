import type Phaser from "phaser";
import type { TeamColors } from "../../types/Team";
import {
  staffTerraceCorners,
  type staffTerraceLayout,
} from "../presentation/sidelineLayout";
import type { BoardProjection } from "../presentation/sidelineRoutes";
import { activeLayout } from "../variants/activeMatch";
import type { Surface } from "../variants/pitchLayouts";

type TerraceLayout = ReturnType<typeof staffTerraceLayout>;

const TERRACE_FLOORS: Record<
  Surface,
  { base: number; tiles: [number, number] }
> = {
  grass: { base: 0x62462d, tiles: [0x79593b, 0x705135] },
  cobbles: { base: 0x2c2722, tiles: [0x544d45, 0x4a443d] },
  sand: { base: 0x6e2f25, tiles: [0x9a3f30, 0xcbb994] },
  sewer: { base: 0x22281f, tiles: [0x414a3e, 0x394036] },
};

export function terraceFloor(
  scene: Phaser.Scene,
  layout: TerraceLayout,
  options: { kit: TeamColors; project: BoardProjection }
) {
  const { kit, project } = options;
  const corners = staffTerraceCorners(layout).map((p) => project(p.x, p.y));
  const surface = activeLayout().surface;
  const style = TERRACE_FLOORS[surface];
  const floor = scene.add.graphics().setDepth(5);
  floor.fillStyle(style.base, surface === "grass" ? 1 : 0.39).fillPoints(corners, true);
  for (let col = 0; col < layout.width; col++) {
    for (let row = 0; row < 3; row++) {
      const tile = (
        [
          [col + 0.04, row + 0.04],
          [col + 0.96, row + 0.04],
          [col + 0.96, row + 0.9],
          [col + 0.04, row + 0.9],
        ] as const
      ).map(([x, y]) => project(layout.x + x, layout.y + y * layout.direction));
      floor
        .fillStyle(style.tiles[(col + row) % 2] ?? style.base, surface === "grass" ? 1 : 0.18)
        .fillPoints(tile, true);
    }
  }
  floor.lineStyle(2, kit.primary, 0.9).strokePoints(corners, true);
  return { floor, corners };
}

export function terraceLabel(
  scene: Phaser.Scene,
  layout: TerraceLayout,
  project: BoardProjection
): Phaser.GameObjects.Text {
  const at = project(layout.x + layout.width / 2, layout.y);
  return scene.add
    .text(at.x, at.y, "SIDELINE CREW", {
      fontFamily: "Georgia, serif",
      fontSize: "14px",
      color: "#ead9b7",
      stroke: "#352617",
      strokeThickness: 3,
    })
    .setOrigin(0.5)
    .setAngle(26.565)
    .setDepth(6);
}

import Phaser from "phaser";

export const TAG_COLOR = "#fff3b0";

const REROLL_ICON = "roll-tag-reroll";
const REROLL_GREEN = 0x4fb35c;
const ICON_SIZE = 24;
const ICON_GAP = 2;
const PART_GAP = 9;
const PAD_X = 5;
const PAD_Y = 1;

const TEXT_STYLE = {
  fontFamily: "Arial, sans-serif",
  fontSize: "22px",
  fontStyle: "bold",
  color: TAG_COLOR,
};

export interface TagPart {
  base: string;
  reroll: boolean;
}

export interface RollTagSpec {
  lines: TagPart[][];
  name: string;
  originY: 0 | 1;
  alpha: number;
}

type TagItem = Phaser.GameObjects.Text | Phaser.GameObjects.Image;

function ensureRerollIcon(scene: Phaser.Scene): void {
  if (scene.textures.exists(REROLL_ICON)) return;
  const size = ICON_SIZE * 2;
  const graphics = scene.make.graphics({ x: 0, y: 0 }, false);
  graphics.lineStyle(5.2, 0xffffff, 1);
  graphics.beginPath();
  graphics.arc(24, 24, 14.8, Phaser.Math.DegToRad(335), Phaser.Math.DegToRad(277));
  graphics.strokePath();
  graphics.fillStyle(0xffffff, 1);
  graphics.fillTriangle(34.4, 11.46, 26.98, 2.02, 23.26, 15.94);
  graphics.generateTexture(REROLL_ICON, size, size);
  graphics.destroy();
}

function layoutLine(
  scene: Phaser.Scene,
  line: TagPart[]
): { items: TagItem[]; width: number; height: number } {
  const items: TagItem[] = [];
  let x = 0;
  let height = 0;
  for (const [i, part] of line.entries()) {
    if (i > 0) x += PART_GAP;
    const text = scene.add
      .text(x, 0, part.reroll ? part.base : `${part.base}+`, TEXT_STYLE)
      .setResolution(2)
      .setOrigin(0, 0.5);
    items.push(text);
    x += text.width;
    height = Math.max(height, text.height);
    if (!part.reroll) continue;
    items.push(
      scene.add
        .image(x + ICON_GAP + ICON_SIZE / 2, 0, REROLL_ICON)
        .setDisplaySize(ICON_SIZE, ICON_SIZE)
        .setTint(REROLL_GREEN)
    );
    x += ICON_GAP + ICON_SIZE;
  }
  return { items, width: x, height };
}

export function drawRollTag(
  scene: Phaser.Scene,
  at: { x: number; y: number },
  spec: RollTagSpec
): Phaser.GameObjects.Container {
  ensureRerollIcon(scene);
  const tag = scene.add.container(at.x, at.y).setName(spec.name).setAlpha(spec.alpha);
  const rows = spec.lines.map((line) => layoutLine(scene, line));
  const width = Math.max(...rows.map((row) => row.width)) + 2 * PAD_X;
  const height = rows.reduce((sum, row) => sum + row.height, 0) + 2 * PAD_Y;
  const top = spec.originY === 1 ? -height : 0;
  tag.add(scene.add.rectangle(0, top, width, height, 0x16130f, 0.9).setOrigin(0.5, 0));
  let y = top + PAD_Y;
  for (const row of rows) {
    for (const item of row.items) {
      item.setPosition(item.x - row.width / 2, y + row.height / 2);
      tag.add(item);
    }
    y += row.height;
  }
  return tag;
}

import type Phaser from "phaser";
import type { StadiumMeta } from "../../../boundary/stadium";
import { groundFrame, groundSprites } from "../../presentation/groundMotion";
import { prefersReducedMotion } from "../../presentation/motion";

const SHEET = "stadium:sidelines";

export function preloadAtmosphere(scene: Phaser.Scene) {
  if (prefersReducedMotion() || scene.textures.exists(SHEET)) return;
  scene.load.spritesheet(SHEET, "/stadium/sidelines.webp", {
    frameWidth: 80,
    frameHeight: 80,
  });
}

export function animateGround(scene: Phaser.Scene, path: string, meta: StadiumMeta) {
  if (prefersReducedMotion() || !scene.textures.exists(SHEET)) return;
  const sprites = groundSprites(path, meta).map((sprite) => {
    const image = scene.add.image(sprite.x, sprite.y, SHEET, groundFrame(sprite, 0))
      .setOrigin(0.5, 0.88)
      .setScale(sprite.scale)
      .setDepth(0.1);
    if (sprite.pose === "water") image.setAlpha(0.53);
    return { image, sprite };
  });
  if (sprites.length === 0) return;
  let tick = 0;
  const timer = scene.time.addEvent({
    delay: 95,
    loop: true,
    callback() {
      tick++;
      for (const { image, sprite } of sprites) {
        image.setFrame(groundFrame(sprite, tick));
      }
    },
  });
  return () => {
    timer.remove();
    for (const { image } of sprites) image.destroy();
  };
}

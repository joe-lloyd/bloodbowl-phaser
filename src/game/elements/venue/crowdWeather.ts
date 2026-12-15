import type Phaser from "phaser";
import type { StadiumMeta } from "../../../boundary/stadium";
import { drawShelter, type Shelter, shelterSpots } from "../../presentation/crowdShelter";
import { groundSprites } from "../../presentation/groundMotion";
import { prefersReducedMotion } from "../../presentation/motion";

function canopy(scene: Phaser.Scene, kind: Shelter) {
  const key = `crowd:${kind}`;
  if (!scene.textures.exists(key)) {
    const sheet = scene.textures.createCanvas(key, 64, 64);
    if (!sheet) return null;
    drawShelter(sheet.context, kind);
    sheet.refresh();
  }
  return key;
}

export function crowdWeather(scene: Phaser.Scene, path: string, meta: StadiumMeta) {
  let current: Shelter | null = null;
  let open: Phaser.GameObjects.Image[] = [];

  return (kind: Shelter | null) => {
    if (kind === current) return;
    current = kind;
    const reduced = prefersReducedMotion();
    for (const image of open) {
      scene.tweens.killTweensOf(image);
      if (reduced) image.destroy();
      else scene.tweens.add({
        targets: image,
        alpha: 0,
        scaleX: 0.1,
        duration: 620,
        onComplete: () => { image.destroy(); },
      });
    }
    open = [];
    if (!kind) return;
    const key = canopy(scene, kind);
    if (!key) return;
    const spots = shelterSpots(groundSprites(path, meta));
    for (const spot of spots) {
      const image = scene.add.image(spot.x, spot.y, key).setDepth(0.2).setScale(spot.scale);
      open.push(image);
      if (reduced) continue;
      image.setScale(0.1, spot.scale).setAlpha(0);
      scene.tweens.add({
        targets: image,
        delay: spot.delay,
        scaleX: spot.scale,
        alpha: 1,
        duration: 420,
        ease: "Sine.easeOut",
      });
    }
  };
}

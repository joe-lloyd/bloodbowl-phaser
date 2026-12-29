import { pitchSpeed } from "./pitchSpeed";
import Phaser from "phaser";
import { isDrawn } from "./drawnScenes";

const EVERY_FLAG = 15;
const redraw = new WeakSet<Phaser.Game>();

class DrawnFrame {
  private readonly values: unknown[] = [];
  private at = 0;
  private changed = false;

  begin(): void {
    this.at = 0;
    this.changed = false;
  }

  differs(): boolean {
    if (this.values.length === this.at) return this.changed;
    this.values.length = this.at;
    return true;
  }

  note(value: unknown): this {
    if (this.values[this.at] !== value) {
      this.values[this.at] = value;
      this.changed = true;
    }
    this.at += 1;
    return this;
  }

  pair(a: unknown, b: unknown): this {
    return this.note(a).note(b);
  }

  three(a: unknown, b: unknown, c: unknown): this {
    return this.note(a).note(b).note(c);
  }
}

export function redrawPausedPitch(game: Phaser.Game): void {
  redraw.add(game);
}

export function renderOnlyOnChange(game: Phaser.Game): void {
  const { renderer, scene: scenes } = game;

  const drawn = new DrawnFrame();
  const size = { width: 0, height: 0 };
  let skip = false;

  game.events.on(Phaser.Core.Events.POST_STEP, () => {
    const requested = redraw.delete(game);
    const { width, height } = game.scale;
    if (!(globalThis as any).__film && !requested && pitchSpeed() === 0 && size.width === width && size.height === height) {
      skip = true;
      return;
    }
    size.width = width;
    size.height = height;
    drawn.begin();
    drawn.pair(width, height);
    for (const scene of game.scene.getScenes(false)) if (isDrawn(scene)) noteScene(scene, drawn);
    skip = !drawn.differs() && !requested;
  });

  const preRender = renderer.preRender.bind(renderer);
  const postRender = renderer.postRender.bind(renderer);
  const render = scenes.render.bind(scenes);
  renderer.preRender = () => {
    if (!skip) preRender();
  };
  renderer.postRender = () => {
    if (!skip) postRender();
  };
  scenes.render = (target) => {
    if (!skip) render(target);
  };
}

function noteScene(scene: Phaser.Scene, frame: DrawnFrame): void {
  frame.pair(scene.sys.settings.key, scene.sys.settings.visible);
  for (const camera of scene.cameras.cameras) noteCamera(camera, frame);
  for (const object of scene.children.list) noteObject(object, frame);
}

function noteCamera(camera: Phaser.Cameras.Scene2D.Camera, frame: DrawnFrame): void {
  const { fadeEffect, flashEffect, shakeEffect } = camera;
  frame
    .three(camera.visible, camera.x, camera.y)
    .pair(camera.width, camera.height)
    .pair(camera.scrollX, camera.scrollY)
    .pair(camera.zoomX, camera.zoomY)
    .pair(camera.alpha, camera.backgroundColor.color32)
    .three(fadeEffect.isRunning, fadeEffect.isComplete, fadeEffect.progress)
    .pair(flashEffect.isRunning, flashEffect.progress)
    .pair(shakeEffect.isRunning, shakeEffect.progress);
}

function noteObject(object: Phaser.GameObjects.GameObject, frame: DrawnFrame): void {
  frame.pair(object, object.renderFlags);
  if (object.renderFlags !== EVERY_FLAG) return;
  if (object instanceof Phaser.GameObjects.Container) noteContainer(object, frame);
  else if (object instanceof Phaser.GameObjects.Image || object instanceof Phaser.GameObjects.Sprite) notePicture(object, frame);
  else if (object instanceof Phaser.GameObjects.Text) {
    notePicture(object, frame);
    frame.three(object.text, object.style.color, object.style.stroke);
  } else if (object instanceof Phaser.GameObjects.Graphics) {
    noteTransform(object, frame);
    frame.pair(object.visible, object.alpha).pair(object.depth, object.mask);
    for (const command of object.commandBuffer) frame.note(command);
  } else if (object instanceof Phaser.GameObjects.Shape) noteShape(object, frame);
  else frame.note(NaN);
}

function noteContainer(container: Phaser.GameObjects.Container, frame: DrawnFrame): void {
  noteTransform(container, frame);
  frame.pair(container.visible, container.alpha).pair(container.depth, container.list.length);
  for (const child of container.list) noteObject(child, frame);
}

type Picture = Phaser.GameObjects.Image | Phaser.GameObjects.Sprite | Phaser.GameObjects.Text;

function notePicture(picture: Picture, frame: DrawnFrame): void {
  noteTransform(picture, frame);
  frame
    .three(picture.visible, picture.alpha, picture.depth)
    .three(picture.blendMode, picture.originX, picture.originY)
    .pair(picture.flipX, picture.flipY)
    .pair(picture.texture.key, picture.frame.name)
    .pair(picture.frame.cutWidth, picture.frame.cutHeight)
    .pair(picture.tintTopLeft, picture.tintTopRight)
    .pair(picture.tintBottomLeft, picture.tintBottomRight)
    .pair(picture.tintFill, picture.mask);
}

function noteShape(shape: Phaser.GameObjects.Shape, frame: DrawnFrame): void {
  noteTransform(shape, frame);
  frame
    .three(shape.visible, shape.alpha, shape.depth)
    .pair(shape.originX, shape.originY)
    .pair(shape.width, shape.height)
    .three(shape.isFilled, shape.fillColor, shape.fillAlpha)
    .three(shape.isStroked, shape.strokeColor, shape.strokeAlpha)
    .three(shape.lineWidth, shape.mask, shape.pathData);
}

function noteTransform(
  object: Phaser.GameObjects.Components.Transform & Phaser.GameObjects.Components.ScrollFactor,
  frame: DrawnFrame
): void {
  frame
    .pair(object.x, object.y)
    .three(object.scaleX, object.scaleY, object.rotation)
    .pair(object.scrollFactorX, object.scrollFactorY);
}

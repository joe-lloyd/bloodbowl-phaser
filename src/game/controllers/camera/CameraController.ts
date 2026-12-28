import type { CameraScene, CameraLens, CameraPitch, CameraBus, HeldKey } from "./cameraPorts";
import Phaser from "phaser";
import { GameEventNames } from "../../../types/events";
import { prefersReducedMotion as reducedMotion } from "../../presentation/motion";
import { MATCH_STYLE } from "../../presentation/matchStyle";
import { ISO } from "../../elements/GridUtils";
import { activeLayout } from "../../variants/activeMatch";
import { GameConfig } from "../../../config/GameConfig";
import { isTyping } from "../../presentation/keyboardFocus";
import { PHONE_QUERY, matchesMedia } from "../../presentation/phoneLayout";
import { phoneArea, phoneZoom } from "./phoneCamera";
import { bestBy } from "../../core/order";

interface Point {
  x: number;
  y: number;
}

type FocusPoints = [Point, ...Point[]];

const pressed = (keys: HeldKey[]) => (keys.some((key) => key.isDown) ? 1 : 0);

const along = ({ anchor,low,high,half }: { anchor: number; low: number; high: number; half: number; }) =>
  high - low <= 2 * half
    ? (low + high) / 2
    : Math.min(Math.max(anchor, low + half), high - half);

const overrun = ({ low, high, from, to }: { low: number; high: number; from: number; to: number }) =>
  low < from ? low - from : Math.max(0, high - to);

interface Shot {
  points: FocusPoints;
  action: FocusPoints;
  anchor: Point;
}

type View =
  | { kind: "overview" }
  | { kind: "following"; area: ScreenRect }
  | (Shot & { kind: "framed"; move: "centre" | "nudge"; area: ScreenRect; centre: Point; zoom: number })
  | { kind: "free" };

type Framed = Extract<View, { kind: "framed" }>;
type Held = Extract<View, { kind: "framed" | "following" }>;

const MOVE_MS = 700;

const EASE = "Sine.easeInOut";

const KEY_PAN_PX_PER_S = 900;

export interface ScreenRect {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

function defaultHudRects(width: number, height: number): ScreenRect[] {
  const column = Math.min(288, width * 0.4);
  return [
    { left: 16, top: 16, right: 16 + column, bottom: height - 16 },
    {
      left: width - 16 - column,
      top: 16,
      right: width - 16,
      bottom: height - 16,
    },
    { left: width / 2 - 260, top: 0, right: width / 2 + 260, bottom: 86 },
  ];
}

const REFRAME_TOLERANCE_PX = 8;

const REFRAME_MS = 350;
const NUDGE_ROOM_PX = 48;
const PAN_DEADBAND_PX = 64;

const PANEL_MARGIN_PX = 24;

const TEAM_MAX_ZOOM = 42 / ISO.tileHeight;

function clearArea(
  width: number,
  height: number,
  panels: ScreenRect[]
): ScreenRect {
  const area = {
    left: PANEL_MARGIN_PX,
    top: PANEL_MARGIN_PX,
    right: width - PANEL_MARGIN_PX,
    bottom: height - PANEL_MARGIN_PX,
  };
  const size = (r: ScreenRect) =>
    Math.max(0, r.right - r.left) * Math.max(0, r.bottom - r.top);
  const padded = panels
    .map((p) => ({
      left: p.left - PANEL_MARGIN_PX,
      top: p.top - PANEL_MARGIN_PX,
      right: p.right + PANEL_MARGIN_PX,
      bottom: p.bottom + PANEL_MARGIN_PX,
    }))
    .sort((a, b) => size(b) - size(a));
  const bands = padded.filter((p) => p.left <= 0 && p.right >= width);
  for (const p of [...bands, ...padded.filter((p) => !bands.includes(p))]) {
    const overlaps =
      p.left < area.right &&
      p.right > area.left &&
      p.top < area.bottom &&
      p.bottom > area.top;
    if (!overlaps) continue;
    const touchesLeft = p.left <= area.left;
    const touchesRight = p.right >= area.right;
    const sideColumn = touchesLeft !== touchesRight;
    const cuts: ScreenRect[] = [
      { ...area, left: Math.max(area.left, p.right) },
      { ...area, right: Math.min(area.right, p.left) },
      ...(bands.length > 0 && sideColumn
        ? []
        : [
            { ...area, top: Math.max(area.top, p.bottom) },
            { ...area, bottom: Math.min(area.bottom, p.top) },
          ]),
    ];
    const best = bestBy(cuts, size);

    if (best && size(best) > 0) Object.assign(area, best);
  }
  return area;
}

const middleOf = (area: ScreenRect): Point => ({
  x: (area.left + area.right) / 2,
  y: (area.top + area.bottom) / 2,
});

const holds = (area: ScreenRect, { x, y }: Point): boolean =>
  x >= area.left && x <= area.right && y >= area.top && y <= area.bottom;

function shifted(previous: ScreenRect, area: ScreenRect): boolean {
  return (
    Math.max(
      Math.abs(area.left - previous.left),
      Math.abs(area.right - previous.right),
      Math.abs(area.top - previous.top),
      Math.abs(area.bottom - previous.bottom)
    ) > REFRAME_TOLERANCE_PX
  );
}

function narrowed(previous: ScreenRect, area: ScreenRect): boolean {
  return (
    Math.max(
      area.left - previous.left,
      previous.right - area.right,
      area.top - previous.top,
      previous.bottom - area.bottom
    ) > REFRAME_TOLERANCE_PX
  );
}

export const CAMERA_INTRO_MS = 1250;

const ZOOM_PER_PIXEL = 0.001;

const WHEEL_STEP_MAX = 200;

const LINE_PIXELS = 16;

export class CameraController {
  private camera: CameraLens;
  private readonly worldMidpoint: Readonly<Point>;
  private scene: CameraScene;
  private pitch: CameraPitch;
  private dugoutPoints: Point[];
  private eventBus: (CameraBus) | undefined;
  private manual = false;
  private coachZoomed = false;
  private view: View = { kind: "overview" };
  private size: { width: number; height: number };
  private minZoom = Infinity;
  private fitZoomComplete: (() => void) | undefined;

  private handoffTimer: ({ remove(dispatchCallback?: boolean): unknown }) | undefined;
  private unsubscribers: (() => void)[] = [];

  private readonly hudRects: (() => ScreenRect[] | undefined) | undefined;
  private readonly phone: () => boolean;
  constructor(
{ scene,worldMidpoint,pitch,world,dugoutPoints,eventBus,hudRects,phone }: { scene: CameraScene; worldMidpoint: Readonly<Point>; pitch: CameraPitch; world: { width: number; height: number; }; dugoutPoints: Point[]; eventBus?: CameraBus; hudRects?: () => ScreenRect[]|undefined; phone?: () => boolean; }  ) {
    this.hudRects = hudRects;
    this.phone = phone ?? (() => matchesMedia(PHONE_QUERY));
    this.size = { width: scene.scale.width, height: scene.scale.height };
    this.scene = scene;
    this.camera = scene.cameras.main;
    this.worldMidpoint = worldMidpoint;
    this.pitch = pitch;
    this.dugoutPoints = dugoutPoints;
    this.eventBus = eventBus;

    this.camera.setBackgroundColor(MATCH_STYLE.background);
    this.camera.setBounds(0, 0, world.width, world.height);

    this.bindInput();
    this.scene.scale.on("resize", this.onResize, this);
    this.snap(this.overviewFraming());
  }

  private frame(
{ points,pad=1.12,topInset=0,sideInset=0 }: { points: Point[]; pad?: number; topInset?: number; sideInset?: number; }  ): { centre: Point; zoom: number } {
    const xs = points.map((p) => p.x);
    const ys = points.map((p) => p.y);
    const x0 = Math.min(...xs);
    const x1 = Math.max(...xs);
    const y0 = Math.min(...ys) - 70;
    const y1 = Math.max(...ys);
    const { width, height } = this.scene.scale;
    const zoom = Math.min(
      (width - 2 * sideInset) / ((x1 - x0) * pad),
      (height - topInset) / ((y1 - y0) * pad)
    );
    return {
      centre: { x: (x0 + x1) / 2, y: (y0 + y1) / 2 - topInset / (2 * zoom) },
      zoom,
    };
  }

  private pitchCorners(): Point[] {
    const cols = GameConfig.PITCH_WIDTH;
    const rows = GameConfig.PITCH_HEIGHT;
    return ([
      [0, 0],
      [cols, 0],
      [0, rows],
      [cols, rows],
    ] as const).map(([x, y]) => this.pitch.getPointPosition(x, y));
  }

  private overviewFraming() {
    if (this.phone()) return this.pitchFraming();
    return this.frame({ points: [...this.pitchCorners(),...this.dugoutPoints],pad: 1.06,topInset: 96 });
  }

  private pitchFraming(): { centre: Point; zoom: number } {
    const corners = this.pitchCorners();
    const { zoom } = this.frame({ points: corners, pad: 1.06, topInset: 96 });
    const { centre } = this.frame({ points: corners });
    const area = this.clearAreaNow();
    return { centre: { x: centre.x, y: this.centreInArea(centre, area, zoom).y }, zoom };
  }

  private snap({ centre, zoom }: { centre: Point; zoom: number }): void {
    this.allowFraming(centre, zoom);
    this.camera.setZoom(zoom);
    this.camera.centerOn(centre.x, centre.y);
  }

  private glide(centre: Point, zoom: number, duration = MOVE_MS): void {
    this.stopFollow();
    this.view = { kind: "free" };
    if (reducedMotion()) {
      this.snap({ centre, zoom });
      return;
    }
    this.allowFraming(centre, Math.min(this.camera.zoom, zoom));
    if (zoom !== this.camera.zoom)
      this.camera.zoomTo(zoom, duration, EASE, true);
    this.camera.pan(centre.x, centre.y, duration, EASE, true);
  }

  private allowFraming(centre: Point, zoom: number): void {
    this.minZoom = Math.min(this.minZoom, zoom * 0.8);
    const bounds = this.camera.getBounds();
    const halfWidth = this.camera.width / (2 * zoom);
    const halfHeight = this.camera.height / (2 * zoom);
    const left = Math.min(bounds.x, centre.x - halfWidth);
    const top = Math.min(bounds.y, centre.y - halfHeight);
    this.camera.setBounds(
      left,
      top,
      Math.max(bounds.right, centre.x + halfWidth) - left,
      Math.max(bounds.bottom, centre.y + halfHeight) - top
    );
  }

  private cancelCameraWork(stopPan = true): void {
    if (this.fitZoomComplete) {
      this.camera.off("camerazoomcomplete", this.fitZoomComplete);
      this.fitZoomComplete = undefined;
    }
    this.handoffTimer?.remove(false);
    this.handoffTimer = undefined;
    if (stopPan) this.camera.panEffect.reset();
    this.camera.zoomEffect.reset();
    this.stopFollow();
  }

  private publishState(state: "neutral" | "active", duration: number): void {
    this.eventBus?.emit(GameEventNames.Camera_StateChanged, {
      state,
      duration,
    });
  }

  public intro(duration = CAMERA_INTRO_MS): void {
    this.cancelCameraWork();
    const target = this.overviewFraming();
    this.view = { kind: "overview" };
    if (reducedMotion()) {
      this.snap(target);
      return;
    }

    const centre = this.camera.roundPixels
      ? {
          x:
            Math.floor(target.centre.x - this.camera.width / 2) +
            this.camera.width / 2,
          y:
            Math.floor(target.centre.y - this.camera.height / 2) +
            this.camera.height / 2,
        }
      : target.centre;
    this.snap({ centre, zoom: target.zoom * 0.72 });
    this.camera.zoomTo(target.zoom, duration, "Cubic.easeInOut", true);
  }

  public overview(duration = MOVE_MS): void {
    this.cancelCameraWork();
    if (this.keepsCoachZoom()) return;
    const { centre, zoom } = this.overviewFraming();
    this.glide(centre, zoom, duration);
    this.view = { kind: "overview" };
    this.publishState("neutral", duration);
  }

  private keepsCoachZoom(): boolean {
    return this.coachZoomed && this.phone();
  }

  private fitZoom(box: ScreenRect, area: ScreenRect): number {
    return Math.min(
      (area.right - area.left) / ((box.right - box.left) * 1.15),
      (area.bottom - area.top) / ((box.bottom - box.top) * 1.15),
      TEAM_MAX_ZOOM
    );
  }

  private actionZoom(box: ScreenRect, area: ScreenRect, elsewhere: number): number {
    if (!this.phone()) return elsewhere;
    return phoneZoom({
      fit: this.fitZoom(box, area),
      current: this.camera.zoom,
      coachZoomed: this.coachZoomed,
    });
  }

  public focus(point: Point, duration = MOVE_MS, force = false): void {
    if (this.manual && !force) return;
    this.trackPoints([point], duration, point);
  }

  public focusSquare(x: number, y: number, duration = MOVE_MS): void {
    this.focus(this.pitch.getPixelPosition(x, y), duration);
  }

  private projectSquares(squares: Point[]): FocusPoints | null {
    const [first, ...rest] = squares;
    if (!first) return null;
    return [this.pitch.getPixelPosition(first.x, first.y), ...rest.map((square) => this.pitch.getPixelPosition(square.x, square.y))];
  }

  public focusSquares(squares: Point[], duration = MOVE_MS): void {
    if (this.manual) return;
    const points = this.projectSquares(squares);
    if (points) this.trackPoints(points, duration, points[0]);
  }

  private pointBox(points: Point[]): ScreenRect {
    return {
      left: Math.min(...points.map((p) => p.x)) - 50,
      right: Math.max(...points.map((p) => p.x)) + 50,
      top: Math.min(...points.map((p) => p.y)) - 70,
      bottom: Math.max(...points.map((p) => p.y)) + 25,
    };
  }

  private centreInArea(middle: Point, area: ScreenRect, zoom: number): Point {
    const { width, height } = this.scene.scale;
    return {
      x: middle.x - (area.left + area.right - width) / 2 / zoom,
      y: middle.y - (area.top + area.bottom - height) / 2 / zoom,
    };
  }

  private aim({ points, anchor, area, zoom }: { points: FocusPoints; anchor: Point; area: ScreenRect; zoom: number }) {
    const box = this.pointBox(points);
    const halfWidth = (area.right - area.left) / (2 * 1.15 * zoom);
    const halfHeight = (area.bottom - area.top) / (2 * 1.15 * zoom);
    const centre = this.centreInArea(
      {
        x: along({ anchor: anchor.x,low: box.left,high: box.right,half: halfWidth }),
        y: along({ anchor: anchor.y,low: box.top,high: box.bottom,half: halfHeight }),
      },
      area,
      zoom
    );
    const fits =
      box.right - box.left <= 2 * halfWidth &&
      box.bottom - box.top <= 2 * halfHeight;
    return { centre, fits };
  }

  private heldCentre(): Point {
    if (this.view.kind === "framed" && this.camera.panEffect.isRunning) return this.view.centre;
    return { x: this.worldMidpoint.x, y: this.worldMidpoint.y };
  }

  private shiftIntoArea({ points, area, held, zoom }: { points: Point[]; area: ScreenRect; held: Point; zoom: number }): Point {
    const { width, height } = this.scene.scale;
    const box = this.pointBox(points);
    return {
      x: overrun({
        low: box.left,
        high: box.right,
        from: held.x + (area.left - width / 2) / zoom,
        to: held.x + (area.right - width / 2) / zoom,
      }),
      y: overrun({
        low: box.top,
        high: box.bottom,
        from: held.y + (area.top - height / 2) / zoom,
        to: held.y + (area.bottom - height / 2) / zoom,
      }),
    };
  }

  private mayStay({ required, centre, area, held, zoom }: { required: FocusPoints; centre: Point; area: ScreenRect; held: Point; zoom: number }): boolean {
    const shift = this.shiftIntoArea({ points: required, area, held, zoom });
    if (shift.x !== 0 || shift.y !== 0) return false;
    return this.phone() || Math.hypot(centre.x - held.x, centre.y - held.y) * zoom <= PAN_DEADBAND_PX;
  }

  private trackPoints(points: FocusPoints, duration: number, anchor: Point): void {
    const { view } = this;
    const held = this.heldCentre();
    this.cancelCameraWork(false);
    const area = this.clearAreaNow();
    const shot: Shot = { points, action: [anchor], anchor };
    if (view.kind === "framed" && view.move === "nudge" && !this.phone()) {
      this.nudge(shot, { required: points, area, held, duration });
      return;
    }
    const zoom = this.actionZoom(this.pointBox(points), area, this.camera.zoom);
    const { centre, fits } = this.aim({ points, anchor, area, zoom });
    const required: FocusPoints = fits ? points : [points[0]];
    if (view.kind === "framed" && zoom === this.camera.zoom && this.mayStay({ required, centre, area, held, zoom })) {
      this.view = { ...shot, kind: "framed", move: "centre", area, centre: held, zoom };
      return;
    }
    this.glide(centre, zoom, duration);
    this.view = { ...shot, kind: "framed", move: "centre", area, centre, zoom };
    this.publishState("active", duration);
  }

  public keepInView(squares: Point[]): void {
    const points = this.projectSquares(squares);
    if (!points) return;
    const held = this.heldCentre();
    this.cancelCameraWork(false);
    this.nudge(
      { points, action: points, anchor: points[0] },
      { required: points, area: this.clearAreaNow(), held, duration: REFRAME_MS }
    );
  }

  private nudge(
    shot: Shot,
    { required, area, held, duration }: { required: FocusPoints; area: ScreenRect; held: Point; duration: number }
  ): void {
    const { zoom } = this.camera;
    const { fits } = this.aim({ points: required, anchor: shot.anchor, area, zoom });
    const shift = this.shiftIntoArea({ points: fits ? required : [shot.anchor], area, held, zoom });
    const moves = Math.hypot(shift.x, shift.y) * zoom >= 1;
    const room = moves ? NUDGE_ROOM_PX / zoom : 0;
    const centre = {
      x: held.x + shift.x + Math.sign(shift.x) * room,
      y: held.y + shift.y + Math.sign(shift.y) * room,
    };
    if (moves) this.glide(centre, zoom, duration);
    this.view = { ...shot, kind: "framed", move: "nudge", area, centre, zoom };
    if (moves) this.publishState("active", duration);
  }

  public fitSquares(squares: Point[], duration = 420): void {
    this.fitPoints(squares.map((square) => this.pitch.getPixelPosition(square.x, square.y)), duration);
  }

  public fitPoints(world: Point[], duration = 420): void {
    const [first, ...rest] = world;
    if (this.manual || !first) return;
    const points: FocusPoints = [first, ...rest];
    this.cancelCameraWork();
    const area = this.clearAreaNow();
    const box = this.pointBox(points);
    const zoom = this.actionZoom(box, area, this.fitZoom(box, area));
    const anchor = { x: (box.left + box.right) / 2, y: (box.top + box.bottom) / 2 };
    const { centre } = this.aim({ points, anchor, area, zoom });
    const { width, height } = this.scene.scale;
    const willZoom = zoom !== this.camera.zoom && !reducedMotion();
    this.glide(centre, zoom, duration);
    this.view = { kind: "framed", move: "centre", points, action: [anchor], anchor, area, centre, zoom };
    if (willZoom) {
      this.fitZoomComplete = () => {
        this.fitZoomComplete = undefined;
        if (
          !this.handoffTimer &&
          (width !== this.scene.scale.width ||
            height !== this.scene.scale.height)
        )
          this.fitPoints(points, REFRAME_MS);
      };
      this.camera.once("camerazoomcomplete", this.fitZoomComplete);
    }
    this.publishState("active", reducedMotion() ? 0 : duration);
  }

  public handoff(all: Point[], next: Point[]): void {
    this.release();
    if (this.phone()) {
      this.handOver(next.length > 0 ? next : all, 650);
      return;
    }
    if (reducedMotion()) {
      this.handOver(next.length > 0 ? next : all, 0);
      return;
    }
    if (all.length > 0) this.fitSquares(all, 650);
    else this.overview(650);
    this.handoffTimer = this.scene.time.delayedCall(1250, () => {
      this.handoffTimer = undefined;
      if (next.length > 0) this.fitSquares(next, 650);
    });
  }

  private handOver(squares: Point[], duration: number): void {
    if (squares.length > 0) this.fitSquares(squares, duration);
    else this.overview(duration);
  }

  public refreshFraming(reason: "hud" | "resize" = "hud"): void {
    const { view } = this;
    if (this.handoffTimer || view.kind === "free") return;
    if (view.kind === "overview") {
      this.slideOverview();
      return;
    }
    const area = this.clearAreaNow();
    if (reason === "hud" && this.steerGlide(view, area)) return;
    if (reason === "resize") this.reframe(view, area);
    else if (narrowed(view.area, area)) this.uncover(view, area);
  }

  private steerGlide(view: Held, area: ScreenRect): boolean {
    const gliding = this.camera.panEffect.isRunning || this.camera.zoomEffect.isRunning;
    if (view.kind !== "framed" || view.move === "nudge" || !gliding) return false;
    if (shifted(view.area, area)) this.reaim(view, area);
    return true;
  }

  private uncover(view: Held, area: ScreenRect): void {
    if (this.phone()) {
      this.reframe(view, area);
      return;
    }
    if (view.kind === "following") {
      if (!holds(area, middleOf(view.area))) this.followInClearArea(area);
      return;
    }
    const onlyBottomRose = !narrowed({ ...view.area, bottom: area.bottom }, area);
    this.nudge(view, {
      required: onlyBottomRose ? view.action : view.points,
      area,
      held: this.heldCentre(),
      duration: REFRAME_MS,
    });
  }

  private reframe(view: Held, area: ScreenRect): void {
    if (this.camera.zoomEffect.isRunning) return;
    if (view.kind === "following") this.followInClearArea(area);
    else this.trackPoints(view.points, REFRAME_MS, view.anchor);
  }

  private reaim(view: Framed, area: ScreenRect): void {
    const { centre } = this.aim({ points: view.points, anchor: view.anchor, area, zoom: view.zoom });
    this.allowFraming(centre, Math.min(this.camera.zoom, view.zoom));
    if (reducedMotion()) this.camera.centerOn(centre.x, centre.y);
    else this.camera.pan(centre.x, centre.y, REFRAME_MS, EASE, true);
    this.view = { ...view, area, centre };
  }

  private slideOverview(): void {
    if (!this.phone() || this.camera.zoomEffect.isRunning) return;
    const { centre, zoom } = this.overviewFraming();
    const shown = this.worldMidpoint.y;
    if (Math.abs(centre.y - shown) * zoom <= PAN_DEADBAND_PX / 2) return;
    this.glide(centre, this.camera.zoom, REFRAME_MS);
    this.view = { kind: "overview" };
  }

  public clearAreaNow(): ScreenRect {
    const { width, height } = this.scene.scale;
    const panels = this.hudRects?.() ?? defaultHudRects(width, height);
    return this.phone()
      ? phoneArea(panels, { width, height })
      : clearArea(width, height, panels);
  }

  public follow(target: Parameters<CameraLens["startFollow"]>[0]): void {
    if (this.manual) return;
    this.cancelCameraWork();
    this.camera.startFollow(
      target,
      false,
      reducedMotion() ? 1 : 0.08,
      reducedMotion() ? 1 : 0.08
    );
    this.followInClearArea();
    this.publishState("active", 400);
  }

  private followInClearArea(area = this.clearAreaNow()): void {
    this.view = { kind: "following", area };
    this.camera.setFollowOffset(
      (area.left + area.right - this.camera.width) / (2 * this.camera.zoom),
      (area.top + area.bottom - this.camera.height) / (2 * this.camera.zoom)
    );
  }

  public stopFollow(): void {
    if (this.view.kind !== "following") return;
    this.camera.stopFollow();
    this.view = { kind: "free" };
  }

  public release(): void {
    this.cancelCameraWork();
    this.manual = false;
  }

  public forgetCoachZoom(): void {
    this.release();
    this.coachZoomed = false;
  }

  public reset(duration = MOVE_MS): void {
    this.forgetCoachZoom();
    this.overview(duration);
  }

  public showAllPlayers(duration = MOVE_MS): void {
    this.reset(duration);
  }

  public shake(duration = 220, intensity = 0.006): void {
    this.camera.shake(duration, intensity);
  }

  public zoomAt(x: number, y: number, factor: number): void {
    this.takeOver();
    this.coachZoomed = true;
    const camera = this.camera;
    const { venue } = activeLayout();
    const { x: left, y: top, right, bottom } = camera.getBounds();
    const fill = Math.max(camera.width / (right - left), camera.height / (bottom - top));
    const min = venue === "stadium" || venue === "deathbowl"
      ? Math.min(this.minZoom, fill)
      : this.minZoom;
    const zoom = Math.min(
      Math.max(camera.zoom * factor, min),
      Math.max(min * 1.2, 4)
    );

    const shift = 1 / camera.zoom - 1 / zoom;
    camera.scrollX += (x - camera.x - camera.width * camera.originX) * shift;
    camera.scrollY += (y - camera.y - camera.height * camera.originY) * shift;
    camera.setZoom(zoom);
  }

  public panBy(dx: number, dy: number): void {
    this.takeOver();
    this.camera.scrollX -= dx / this.camera.zoom;
    this.camera.scrollY -= dy / this.camera.zoom;
  }

  private wheelScale(mode: number | undefined): number {
    if (mode === 1) return LINE_PIXELS;
    if (mode === 2) return this.camera.height;
    return 1;
  }

  private bindInput(): void {
    const input = this.scene.input;

    input.mouse?.disableContextMenu();

    const onWheel = (...args: [Phaser.Input.Pointer, unknown, number, number]) => {
      const [pointer] = args;
      const dy = args[3];
      const mode = pointer.event instanceof WheelEvent ? pointer.event.deltaMode : undefined;
      const pixels =
        dy * this.wheelScale(mode);
      const turn = Math.max(-WHEEL_STEP_MAX, Math.min(WHEEL_STEP_MAX, pixels));
      const ratio = this.scene.pixelRatio();
      this.zoomAt(pointer.x / ratio, pointer.y / ratio, Math.exp(-turn * ZOOM_PER_PIXEL));
    };
    const onMove = (pointer: Phaser.Input.Pointer) => {
      if (!pointer.rightButtonDown() && !pointer.middleButtonDown()) return;
      const ratio = this.scene.pixelRatio();
      this.panBy(
        (pointer.x - pointer.prevPosition.x) / ratio,
        (pointer.y - pointer.prevPosition.y) / ratio
      );
    };
    input.on("wheel", onWheel);
    input.on("pointermove", onMove);
    this.unsubscribers.push(() => {
      input.off("wheel", onWheel);
      input.off("pointermove", onMove);
    });
    this.bindPanKeys();
  }

  private bindPanKeys(): void {
    const keyboard = this.scene.input.keyboard;
    if (!keyboard) return;
    const { KeyCodes } = Phaser.Input.Keyboard;

    const codes: number[] = [];
    const held = (...bound: number[]) => {
      codes.push(...bound);
      return bound.map((code) => keyboard.addKey(code, false));
    };
    const left = held(KeyCodes.A, KeyCodes.LEFT);
    const right = held(KeyCodes.D, KeyCodes.RIGHT);
    const up = held(KeyCodes.W, KeyCodes.UP);
    const down = held(KeyCodes.S, KeyCodes.DOWN);
    const pan = (delta: number) => {
      const x = pressed(right) - pressed(left);
      const y = pressed(down) - pressed(up);
      if ((!x && !y) || isTyping(document.activeElement)) return;
      const step = (KEY_PAN_PX_PER_S * delta) / 1000 / Math.hypot(x, y);

      this.panBy(-x * step, -y * step);
    };
    const stop = this.scene.eachFrame(pan);
    this.unsubscribers.push(() => {
      stop();
      for (const code of codes) keyboard.removeKey(code, true);
    });
  }

  private takeOver(): void {
    this.manual = true;
    this.cancelCameraWork();
    this.view = { kind: "free" };
    this.publishState("active", 0);
  }

  private readonly onResize = (): void => {
    const before = this.size;
    this.size = { width: this.scene.scale.width, height: this.scene.scale.height };
    if (this.phone()) this.turnWithPhone(before);
    else this.refreshFraming("resize");
  };

  private turnWithPhone(before: { width: number; height: number }): void {
    if (this.view.kind === "overview") {
      this.cancelCameraWork();
      this.snap(this.overviewFraming());
      return;
    }
    const ratio = this.scene.pixelRatio();
    this.camera.scrollX += (before.width - this.size.width) * ratio / 2;
    this.camera.scrollY += (before.height - this.size.height) * ratio / 2;
    this.camera.zoomEffect.reset();
    this.refreshFraming("resize");
  }

  public destroy(): void {
    for (const off of this.unsubscribers) {
      off();
    }
    this.unsubscribers = [];
    this.scene.scale.off("resize", this.onResize, this);
    this.cancelCameraWork();
  }
}

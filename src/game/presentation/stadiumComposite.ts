type Canvas = OffscreenCanvas | HTMLCanvasElement;
type Context = OffscreenCanvasRenderingContext2D | CanvasRenderingContext2D;
type Point = readonly [number, number];

export interface SeatPicture {
  readonly picture: ImageBitmap;
  readonly tint: number;
}

export interface StadiumPictures {
  readonly base: ImageBitmap;
  readonly seats: readonly SeatPicture[];
  readonly origin: Point;
  readonly pitch: readonly (readonly Point[])[];
}

const PROBE_STEP = 16;
const OFF_PITCH_SHADE = "rgba(19,23,31,0.12)";

function contextOf(canvas: Canvas): Context {
  const context: Context | null = "OffscreenCanvas" in globalThis && canvas instanceof OffscreenCanvas
    ? canvas.getContext("2d", { willReadFrequently: true })
    : canvas.getContext("2d", { willReadFrequently: true });
  if (!context) throw new Error("No 2D canvas to paint the stadium on");
  return context;
}

interface Bounds {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

function paintedBounds(picture: ImageBitmap, probe: Canvas): Bounds | null {
  const context = contextOf(probe);
  context.clearRect(0, 0, probe.width, probe.height);
  context.drawImage(picture, 0, 0, probe.width, probe.height);
  const { data } = context.getImageData(0, 0, probe.width, probe.height);
  const found = { left: Infinity, right: -1, top: Infinity, bottom: -1 };
  for (let i = 3; i < data.length; i += 4) {
    if ((data[i] ?? 0) === 0) continue;
    const cell = (i - 3) / 4;
    const row = Math.floor(cell / probe.width);
    found.left = Math.min(found.left, cell % probe.width);
    found.right = Math.max(found.right, cell % probe.width);
    found.top = Math.min(found.top, row);
    found.bottom = row;
  }
  if (found.right < 0) return null;
  const x = Math.max(0, (found.left - 1) * PROBE_STEP);
  const y = Math.max(0, (found.top - 1) * PROBE_STEP);
  return {
    x,
    y,
    width: Math.min(picture.width, (found.right + 2) * PROBE_STEP) - x,
    height: Math.min(picture.height, (found.bottom + 2) * PROBE_STEP) - y,
  };
}

function tintPixels(pixels: Uint8ClampedArray, tint: number): void {
  const red = ((tint >> 16) & 0xff) / 255;
  const green = ((tint >> 8) & 0xff) / 255;
  const blue = (tint & 0xff) / 255;
  for (let i = 0; i < pixels.length; i += 4) {
    if ((pixels[i + 3] ?? 0) === 0) continue;
    pixels[i] = (pixels[i] ?? 0) * red;
    pixels[i + 1] = (pixels[i + 1] ?? 0) * green;
    pixels[i + 2] = (pixels[i + 2] ?? 0) * blue;
  }
}

function drawSeats(context: Context, { picture, tint }: SeatPicture, sheets: { seat: Canvas; probe: Canvas }): void {
  const bounds = paintedBounds(picture, sheets.probe);
  if (!bounds) return;
  const { x, y, width, height } = bounds;
  const seat = contextOf(sheets.seat);
  seat.clearRect(x, y, width, height);
  seat.drawImage(picture, x, y, width, height, x, y, width, height);
  const image = seat.getImageData(x, y, width, height);
  tintPixels(image.data, tint);
  seat.putImageData(image, x, y);
  context.drawImage(sheets.seat, x, y, width, height, x, y, width, height);
}

function shadeOffPitch(context: Context, { base, origin, pitch }: StadiumPictures): void {
  context.globalCompositeOperation = "source-atop";
  context.fillStyle = OFF_PITCH_SHADE;
  context.beginPath();
  context.rect(0, 0, base.width, base.height);
  for (const [first, ...rest] of pitch) {
    if (!first) continue;
    context.moveTo(origin[0] + first[0], origin[1] + first[1]);
    for (const [x, y] of rest) context.lineTo(origin[0] + x, origin[1] + y);
    context.closePath();
  }
  context.fill("evenodd");
}

export function composeStadium<C extends Canvas>(pictures: StadiumPictures, canvasOf: (width: number, height: number) => C): C {
  const { width, height } = pictures.base;
  const canvas = canvasOf(width, height);
  const context = contextOf(canvas);
  context.drawImage(pictures.base, 0, 0);
  const sheets = {
    seat: canvasOf(width, height),
    probe: canvasOf(Math.ceil(width / PROBE_STEP), Math.ceil(height / PROBE_STEP)),
  };
  for (const seat of pictures.seats) drawSeats(context, seat, sheets);
  shadeOffPitch(context, pictures);
  return canvas;
}

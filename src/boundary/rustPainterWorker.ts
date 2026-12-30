import { z } from "zod";
import { type LookJob, lookJobSchema, type LookReply, type PaintedLook } from "./rustPainterJobs";

const PAINTER = "/rust/painter.js";

const isFunction = (value: unknown): boolean => typeof value === "function";

const painterSchema = z.object({
  default: z.custom<() => Promise<{ memory: WebAssembly.Memory }>>(isFunction),
  paint: z.custom<(look: string, files: Uint8Array[]) => PaintedLook & { free: () => void }>(isFunction),
});

async function load() {
  const loaded: unknown = await import(new URL(PAINTER, location.href).href);
  const { default: start, paint } = painterSchema.parse(loaded);
  const { memory } = await start();
  return { paint, memory };
}

const painter = load();

async function fetchBytes(url: string): Promise<Uint8Array> {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`HTTP ${String(response.status)} for ${url}`);
  return new Uint8Array(await response.arrayBuffer());
}

async function paintLook({ look, files, extras }: LookJob): Promise<PaintedLook> {
  const [{ paint }, needed, wanted] = await Promise.all([
    painter,
    Promise.all(files.map((url) => fetchBytes(url))),
    Promise.all(extras.map((url) => fetchBytes(url).then((file) => [file], () => []))),
  ]);
  const painted = paint(look, [...needed, ...wanted.flat()]);
  const { width, heights, pages, names, rects } = painted;
  painted.free();
  return { width, heights, pages, names, rects };
}

async function answer(data: unknown): Promise<LookReply> {
  try {
    const painted = await paintLook(lookJobSchema.parse(data));
    const { memory } = await painter;
    return { painted, memory: memory.buffer.byteLength };
  } catch (error) {
    return { error: error instanceof Error ? error.message : String(error), memory: Infinity };
  }
}

addEventListener("message", ({ data }: MessageEvent) => {
  void answer(data).then((reply) => {
    postMessage(reply, { transfer: (reply.painted?.pages ?? []).map(({ buffer }) => buffer) });
  });
});

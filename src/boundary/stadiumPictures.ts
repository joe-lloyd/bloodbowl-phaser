import { z } from "zod";
import { type PaintedStadium, paintStadium, type StadiumJob } from "./stadiumPainter";

const replySchema = z.union([
  z.object({ folder: z.string(), picture: z.custom<ImageBitmap>((value) => value instanceof ImageBitmap) }),
  z.object({ error: z.string() }),
]);

function pageCanvas(width: number, height: number): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  return canvas;
}

function paintsInWorkers(): boolean {
  return typeof Worker !== "undefined" && typeof OffscreenCanvas !== "undefined";
}

export async function stadiumPicture(job: StadiumJob): Promise<PaintedStadium> {
  if (!paintsInWorkers()) {
    const { folder, canvas } = await paintStadium(job, pageCanvas);
    return { folder, picture: canvas };
  }
  const worker = new Worker(new URL("stadiumPainterWorker.ts", import.meta.url), { type: "module" });
  try {
    return await new Promise((resolve, reject) => {
      worker.addEventListener("message", ({ data }: MessageEvent) => {
        const reply = replySchema.parse(data);
        if ("error" in reply) reject(new Error(reply.error));
        else resolve(reply);
      });
      worker.addEventListener("error", (event) => {
        reject(new Error(event.message));
      });
      worker.postMessage(job);
    });
  } finally {
    worker.terminate();
  }
}

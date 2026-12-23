import { z } from "zod";
import { composeStadium, type SeatPicture } from "../game/presentation/stadiumComposite";
import { parseStadiumMeta } from "./stadium";

const point = z.tuple([z.number(), z.number()]);
const outline = z.array(point);
const seatLayer = z.object({ name: z.string(), tint: z.number() });

export const stadiumJobSchema = z.object({
  folders: z.array(z.string()),
  metaFolder: z.string(),
  seats: z.array(seatLayer),
  pitch: z.array(outline),
});

export type StadiumJob = z.infer<typeof stadiumJobSchema>;

export interface PaintedStadium {
  readonly folder: string;
  readonly picture: ImageBitmap | HTMLCanvasElement;
}

async function fetchPicture(url: string): Promise<ImageBitmap> {
  const response = await fetch(url);
  const type = response.headers.get("content-type") ?? "";
  if (!response.ok || type.includes("text/html")) throw new Error(`No picture at ${url}`);
  return createImageBitmap(await response.blob());
}

async function paintFrom(folder: string, job: StadiumJob) {
  const [base, seats, meta] = await Promise.all([
    fetchPicture(`${folder}/base.webp`),
    Promise.all(job.seats.map(({ name, tint }) =>
      fetchPicture(`${folder}/${name}.webp`).then((picture): SeatPicture[] => [{ picture, tint }], () => [])
    )),
    fetch(`${job.metaFolder}/meta.json`).then(async (response) => parseStadiumMeta(await response.json())),
  ]);
  return { base, seats: seats.flat(), origin: meta.sizes.lo.origin, pitch: job.pitch };
}

export async function paintStadium<C extends OffscreenCanvas | HTMLCanvasElement>(
  job: StadiumJob,
  canvasOf: (width: number, height: number) => C
): Promise<{ folder: string; canvas: C }> {
  let failure: unknown = new Error("No stadium folder to paint");
  for (const folder of job.folders) {
    try {
      return { folder, canvas: composeStadium(await paintFrom(folder, job), canvasOf) };
    } catch (error) {
      failure = error;
    }
  }
  throw failure;
}

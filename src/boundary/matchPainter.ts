import { decompress } from "fzstd";
import { buildMatchAtlas } from "../game/presentation/layered/matchAtlas";
import { fetchLayer } from "./layeredArt";
import type { PaintJob, PaintReply } from "./matchPainterJobs";

const unpack = (packed: Uint8Array<ArrayBuffer>) => Promise.resolve(decompress(packed));

export async function paintMatchLook({ body, moves, ...paint }: PaintJob): Promise<PaintReply> {
  const [layer, dodge] = await Promise.all([
    fetchLayer(`${body}/base`, unpack),
    moves ? fetchLayer(`${body}/dodge`, unpack).catch(() => undefined) : undefined,
  ]);
  if (!layer.palette) throw new Error(`${body} has no smooth palette`);
  const { size, pages, frames } = buildMatchAtlas({ ...paint, layer, palette: layer.palette, ...(dodge && { dodge }) });
  const rects = new Int32Array(Object.values(frames).flatMap(({ page, x, y, w, h, sx, sy }) => [page, x, y, w, h, sx, sy]));
  return { size, pages: [...pages], names: Object.keys(frames), rects };
}

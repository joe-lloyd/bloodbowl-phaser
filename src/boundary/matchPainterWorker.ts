import { paintMatchLook } from "./matchPainter";
import { paintJobSchema } from "./matchPainterJobs";

addEventListener("message", ({ data }: MessageEvent) => {
  paintMatchLook(paintJobSchema.parse(data)).then(
    (painted) => {
      postMessage({ painted }, { transfer: [painted.rects.buffer, ...painted.pages.map(({ pixels }) => pixels.buffer)] });
    },
    (error: unknown) => {
      postMessage({ error: error instanceof Error ? error.message : String(error) });
    }
  );
});

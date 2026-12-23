import { paintStadium, stadiumJobSchema } from "./stadiumPainter";

addEventListener("message", ({ data }: MessageEvent) => {
  paintStadium(stadiumJobSchema.parse(data), (width, height) => new OffscreenCanvas(width, height)).then(
    ({ folder, canvas }) => {
      const picture = canvas.transferToImageBitmap();
      postMessage({ folder, picture }, { transfer: [picture] });
    },
    (error: unknown) => {
      postMessage({ error: error instanceof Error ? error.message : String(error) });
    }
  );
});

import { readFileSync } from "node:fs";
import { open } from "./serve.mjs";
const jobs = JSON.parse(readFileSync(new URL("jobs.json", import.meta.url), "utf8")).filter((_, i) => [0, 1, 10, 12].includes(i));
await open(async (page) => {
  await page.evaluate(async (jobs) => {
    const { composeStadium } = await import("/src/game/presentation/stadiumComposite.ts");
    const load = async (url) => { const picture = await createImageBitmap(await (await fetch(url)).blob()); return picture; };
    for (const job of jobs) {
      const folder = job.folders[0];
      const pictures = await Promise.all([load(`${folder}/base.webp`), ...job.seats.map(({ name }) => load(`${folder}/${name}.webp`))]);
      const [base, ...seats] = pictures; const W = base.width, H = base.height;
      const meta = await (await fetch(`${job.metaFolder}/meta.json`)).json(); const origin = meta.sizes.lo.origin;
      const median = (f) => { const t = []; for (let i = 0; i < 9; i++) { const s = performance.now(); f(); t.push(performance.now() - s); } const first = t[0]; t.sort((a, b) => a - b); return `${first.toFixed(0)} first ${t[4].toFixed(0)} median`; };
      const canvas = median(() => composeStadium({ base, seats: seats.map((picture, i) => ({ picture, tint: job.seats[i].tint })), origin, pitch: job.pitch }, (w, h) => new OffscreenCanvas(w, h)).transferToImageBitmap());
      const strip = new OffscreenCanvas(W, 64).getContext("2d", { willReadFrequently: true });
      const reading = median(() => { for (const picture of pictures) for (let y = 0; y < H; y += 64) { strip.clearRect(0, 0, W, 64); strip.drawImage(picture, 0, -y); strip.getImageData(0, 0, W, 64); } });
      console.log(folder, "| today, whole composite ms:", canvas, "| only handing the pixels to WebAssembly in strips ms:", reading);
    }
  }, jobs);
});

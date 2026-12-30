import { readFileSync } from "node:fs";
import { open } from "./serve.mjs";
const jobs = JSON.parse(readFileSync(new URL("jobs.json", import.meta.url), "utf8"));
await open(async (page) => {
  await page.evaluate(async (jobs) => {
    const { composeStadium } = await import("/src/game/presentation/stadiumComposite.ts");
    const load = async (url) => createImageBitmap(await (await fetch(url)).blob());
    const share = (v) => { const t = v + 128; return (t + (t >> 8)) >> 8; };
    const premul = (d) => { const o = new Uint8Array(d.length); for (let i = 0; i < d.length; i += 4) { const a = d[i + 3]; o[i] = share(d[i] * a); o[i + 1] = share(d[i + 1] * a); o[i + 2] = share(d[i + 2] * a); o[i + 3] = a; } return o; };
    for (const job of jobs) {
      const folder = job.folders[0];
      const [base, ...pictures] = await Promise.all([load(`${folder}/base.webp`), ...job.seats.map(({ name }) => load(`${folder}/${name}.webp`))]);
      const meta = await (await fetch(`${job.metaFolder}/meta.json`)).json(); const origin = meta.sizes.lo.origin;
      const W = base.width, H = base.height;
      const canvasOf = (w, h) => new OffscreenCanvas(w, h);
      const start = performance.now();
      const canvas = composeStadium({ base, seats: pictures.map((picture, i) => ({ picture, tint: job.seats[i].tint })), origin, pitch: job.pitch }, canvasOf);
      const bitmap = canvas.transferToImageBitmap(); const ts = performance.now() - start;
      const make = () => canvasOf(W, H).getContext("2d", { willReadFrequently: true });
      const back = make(); back.drawImage(bitmap, 0, 0); const want = premul(back.getImageData(0, 0, W, H).data);
      const mine = make(); mine.drawImage(base, 0, 0); const out = premul(mine.getImageData(0, 0, W, H).data);
      let part = 0; for (let i = 3; i < out.length; i += 4) if (out[i] !== 255) part++;
      for (const [n, picture] of pictures.entries()) {
        const seat = make(); seat.drawImage(picture, 0, 0); const image = seat.getImageData(0, 0, W, H); const d = image.data; const t = job.seats[n].tint; const c = [(t >> 16 & 255) / 255, (t >> 8 & 255) / 255, (t & 255) / 255];
        for (let i = 0; i < d.length; i += 4) { if (d[i + 3] === 0) continue; for (let k = 0; k < 3; k++) d[i + k] = d[i + k] * c[k]; }
        const s = premul(d); for (let i = 0; i < out.length; i++) out[i] = s[i] + share(out[i] * (255 - s[i | 3]));
      }
      const mask = make(); mask.fillStyle = "#000"; mask.beginPath(); mask.rect(0, 0, W, H);
      for (const [first, ...rest] of job.pitch) { mask.moveTo(origin[0] + first[0], origin[1] + first[1]); for (const [x, y] of rest) mask.lineTo(origin[0] + x, origin[1] + y); mask.closePath(); }
      mask.fill("evenodd"); const m = mask.getImageData(0, 0, W, H).data;
      const area = new Float64Array(W * H);
      job.pitch.forEach((outline, n) => { const pts = outline.map(([x, y]) => [origin[0] + x, origin[1] + y]); pts.forEach((p, i) => { const q = pts[(i + 1) % pts.length]; const down = p[1] < q[1]; const [a, b] = down ? [p, q] : [q, p]; const sign = (down ? 1 : -1) * (n === 0 ? 1 : -1); const slope = (b[0] - a[0]) / (b[1] - a[1]);
        for (let y = Math.max(0, Math.floor(a[1])); y < Math.min(H, Math.ceil(b[1])); y++) { const y0 = Math.max(a[1], y), y1 = Math.min(b[1], y + 1); const h = (y1 - y0) * sign; if (y1 <= y0) continue; const xa = a[0] + (y0 - a[1]) * slope, xb = a[0] + (y1 - a[1]) * slope; const l = Math.min(xa, xb), r = Math.max(xa, xb);
          let before = 0, prior = 0; for (let x = Math.floor(l); x <= Math.floor(r) + 1; x++) { const e = x + 1; const F = e >= r ? e - (l + r) / 2 : e <= l ? 0 : (e - l) ** 2 / (2 * (r - l)); const cell = (F - before) * h; before = F; area[y * W + x] += cell - prior; prior = cell; } } }); });
      const shade = (which) => { const o = out.slice(); const c = [2, 3, 4, 31]; for (let i = 0; i < W * H; i++) { const cov = which(i); if (!cov) continue; const s = c.map((v) => share(v * cov)); const da = o[i * 4 + 3]; for (let k = 0; k < 4; k++) o[i * 4 + k] = share(s[k] * da + o[i * 4 + k] * (255 - s[3])); } return o; };
      let run = 0; const cover = new Uint8Array(W * H); for (let i = 0; i < W * H; i++) { if (i % W === 0) run = 0; run += area[i]; cover[i] = Math.round((1 - Math.min(1, Math.abs(run))) * 255); }
      let off = 0, most = 0; for (let i = 0; i < W * H; i++) { const d = Math.abs(cover[i] - m[i * 4 + 3]); if (d) { off++; most = Math.max(most, d); } }
      const count = (o) => { let n = 0, big = 0; for (let i = 0; i < o.length; i++) if (o[i] !== want[i]) { n++; big = Math.max(big, Math.abs(o[i] - want[i])); } return `${n} (most ${big})`; };
      console.log(folder, `${W}x${H}`, `canvas ${ts.toFixed(0)} ms`, "see-through", part, "| coverage off", off, "most", most, "| bytes different: browser mask", count(shade((i) => m[i * 4 + 3])), "own area", count(shade((i) => cover[i])));
    }
  }, jobs);
});

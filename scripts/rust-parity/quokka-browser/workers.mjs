import { readFileSync } from "node:fs";
import { cpus } from "node:os";
import { open } from "./serve.mjs";
const looks = JSON.parse(readFileSync(new URL("looks.json", import.meta.url), "utf8"));
console.log(cpus()[0].model);
for (const round of [1, 2, 3]) for (const who of ["ts", "rust"]) await open(async (page) => {
  await page.evaluate(async ({ looks, who, round }) => {
    const { paintInWorker } = await import("/src/boundary/matchPainterPool.ts");
    const { paintInRust } = await import("/src/rust/painters.ts");
    const { signal } = new AbortController();
    const scale = 0.625;
    const folder = (model, body) => `/sprites/bloodbowl/${model}/layered/${body}`;
    const ts = ([model, body, size, [primary, secondary]]) => paintInWorker({ body: folder(model, body), moves: true, size, scale, colors: { primary, secondary } }, signal);
    const rust = ([model, body, size, [primary, secondary]]) => paintInRust(JSON.stringify({ size, eighths: scale * 8, primary, secondary }), [`${folder(model, body)}/base.layer`], [`${folder(model, body)}/dodge.layer`]);
    await Promise.all(looks.map(([model, body]) => fetch(`${folder(model, body)}/base.layer`).then((r) => r.arrayBuffer())));
    const paint = who === "ts" ? ts : rust;
    const one = performance.now(); await paint(looks[0]); const first = performance.now() - one;
    const start = performance.now(); const done = await Promise.all(looks.map(paint)); const all = performance.now() - start;
    let note = "";
    if (round === 1 && who === "rust") {
      const theirs = await Promise.all(looks.map(ts)); let wrong = 0, bytes = 0;
      theirs.forEach((want, i) => { const mine = done[i]; if (mine.pages.length !== want.pages.length || mine.names !== want.names.join("\n") || mine.rects.join() !== want.rects.join()) { wrong++; return; } want.pages.forEach((page, n) => { const got = mine.pages[n]; bytes += page.pixels.length; if (mine.width !== page.width || mine.heights[n] !== page.height || got.length !== page.pixels.length) { wrong++; return; } for (let at = 0; at < got.length; at++) if (got[at] !== page.pixels[at]) { wrong++; return; } }); });
      note = `| ${theirs.length} looks from both workers compared, ${bytes} bytes, ${wrong} differ`;
    }
    console.log(who.padEnd(5), "round", round, "| first look in a new worker", first.toFixed(0), "ms |", looks.length, "looks", all.toFixed(0), "ms", note);
  }, { looks, who, round });
});

import { open } from "./serve.mjs";
await open(async (page, browser) => {
  console.log(browser.version());
  await page.evaluate(async () => {
    const load = async (url) => createImageBitmap(await (await fetch(url)).blob());
    const folder = "/stadium/grounds/fair";
    const [base, home] = await Promise.all([load(`${folder}/base.webp`), load(`${folder}/home.webp`)]);
    const W = base.width, H = base.height;
    console.log("size", W, H, home.width, home.height);
    const make = () => { const c = new OffscreenCanvas(W, H); return c.getContext("2d", { willReadFrequently: true }); };
    const round = (x, a) => Math.floor((x * a + 128 + ((x * a + 128) >> 8)) / 256);
    const premul = (d) => { const o = new Uint8Array(d.length); for (let i = 0; i < d.length; i += 4) { const a = d[i + 3]; for (let k = 0; k < 3; k++) { const t = d[i + k] * a + 128; o[i + k] = (t + (t >> 8)) >> 8; } o[i + 3] = a; } return o; };
    const read = (ctx) => premul(ctx.getImageData(0, 0, W, H).data);
    const one = make(); one.drawImage(base, 0, 0); const P0 = read(one);
    const seat = make(); seat.drawImage(home, 0, 0); const raw = seat.getImageData(0, 0, W, H); const S0 = premul(raw.data);
    // tint
    const tint = 0x3f8b1a; const [r, g, b] = [(tint >> 16 & 255) / 255, (tint >> 8 & 255) / 255, (tint & 255) / 255];
    const t = raw.data; for (let i = 0; i < t.length; i += 4) { if (t[i + 3] === 0) continue; t[i] = t[i] * r; t[i + 1] = t[i + 1] * g; t[i + 2] = t[i + 2] * b; }
    const want = premul(t);
    seat.putImageData(raw, 0, 0); const S = read(seat);
    let bad = 0; for (let i = 0; i < S.length; i++) if (S[i] !== want[i]) bad++;
    console.log("put then read equals round premul:", bad, "differ");
    // unpremul formula
    let un = 0, un2 = 0; const again = make(); again.drawImage(home, 0, 0); const u = again.getImageData(0, 0, W, H).data;
    for (let i = 0; i < u.length; i += 4) { const a = u[i + 3]; if (!a) continue; for (let k = 0; k < 3; k++) { if (Math.round(S0[i + k] * 255 / a) !== u[i + k]) un++; if (Math.fround(Math.fround(S0[i+k] / 255) * Math.fround(255 / a)) * 255 + 0.5 >> 0 !== u[i + k]) un2++; } }
    console.log("unpremul round(p*255/a) differs", un, un2);
    const alphas = {}; for (let i = 3; i < P0.length; i += 4) { const k = P0[i] === 255 ? "opaque" : P0[i] === 0 ? "clear" : "part"; alphas[k] = (alphas[k] ?? 0) + 1; } console.log("base alphas", JSON.stringify(alphas));
    const alphas2 = {}; for (let i = 3; i < S.length; i += 4) { const k = S[i] === 255 ? "opaque" : S[i] === 0 ? "clear" : "part"; alphas2[k] = (alphas2[k] ?? 0) + 1; } console.log("seat alphas", JSON.stringify(alphas2));
    one.drawImage(seat.canvas, 0, 0, W, H, 0, 0, W, H); const P1 = read(one);
    const over = { "d*(256-a)>>8": (s, d, a) => s + ((d * (256 - a)) >> 8), "(d*(255-a)+255)>>8": (s, d, a) => s + ((d * (255 - a) + 255) >> 8), "round": (s, d, a) => s + round(d, 255 - a), "(d*(255-a)+127)/255": (s, d, a) => s + Math.floor((d * (255 - a) + 127) / 255) };
    for (const [name, f] of Object.entries(over)) { let n = 0, most = 0; for (let i = 0; i < P1.length; i++) { const v = Math.min(255, f(S[i], P0[i], S[i | 3])); if (v !== P1[i]) { n++; most = Math.max(most, Math.abs(v - P1[i])); } } console.log("over", name, n, "most", most); }
    // shade, a rectangle hole on whole pixels
    one.globalCompositeOperation = "source-atop"; one.fillStyle = "rgba(19,23,31,0.12)"; one.beginPath(); one.rect(0, 0, W, H); one.rect(400, 300, 200, 200); one.fill("evenodd");
    const P2 = read(one); const c = [19, 23, 31];
    const alpha = 31; const div255 = (v) => (v + 255) >> 8; const exact = (v) => { const t = v + 128; return (t + (t >> 8)) >> 8; };
    const shades = {
      "lowp a31": (d, k, da) => k === 3 ? div255(alpha * da + d * (255 - alpha)) : div255(div255(c[k] * alpha) * da + d * (255 - alpha)),
      "lowp a31 exact premul": (d, k, da) => k === 3 ? div255(alpha * da + d * (255 - alpha)) : div255(exact(c[k] * alpha) * da + d * (255 - alpha)),
      "exact a31": (d, k, da) => k === 3 ? exact(alpha * da + d * (255 - alpha)) : exact(exact(c[k] * alpha) * da + d * (255 - alpha)),
      "float": (d, k, da) => { const a = 0.12, D = da / 255, v = k === 3 ? D : c[k] / 255 * a * D + d / 255 * (1 - a); return Math.round(v * 255); },
      "float a31": (d, k, da) => { const a = 31 / 255, D = da / 255, v = k === 3 ? D : c[k] / 255 * a * D + d / 255 * (1 - a); return Math.round(v * 255); },
    };
    for (const [name, f] of Object.entries(shades)) { let n = 0, most = 0, in_ = 0; for (let i = 0; i < P2.length; i++) { const x = (i >> 2) % W, y = Math.floor((i >> 2) / W); const hole = x >= 400 && x < 600 && y >= 300 && y < 500; const v = hole ? P1[i] : f(P1[i], i & 3, P1[i | 3]); if (v !== P2[i]) { n++; if (hole) in_++; most = Math.max(most, Math.abs(v - P2[i])); } } console.log("shade", name, n, "in hole", in_, "most", most); }
  });
});

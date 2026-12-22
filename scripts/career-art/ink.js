const W = 887, H = 1774, S = 2;
const BIG = 4000;
const INK = "#1b100e";

function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function P(s) {
  if (typeof s !== "string") return s;
  return s.trim().split(/\s+/).map(t => {
    const c = t.endsWith("!");
    const [x, y] = t.replace("!", "").split(",").map(Number);
    return { x, y, c };
  });
}

const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

function tangent(p0, p1, p2) {
  if (!p0 || !p2) return null;
  const d0 = Math.sqrt(dist(p0, p1)) || 1e-3, d1 = Math.sqrt(dist(p1, p2)) || 1e-3;
  return {
    x: ((p1.x - p0.x) / d0 * d1 + (p2.x - p1.x) / d1 * d0) / (d0 + d1),
    y: ((p1.y - p0.y) / d0 * d1 + (p2.y - p1.y) / d1 * d0) / (d0 + d1),
  };
}

function curve(input, closed = true, step = 3) {
  const p = P(input), n = p.length, out = [];
  const at = i => closed ? p[(i + n) % n] : p[i];
  const segs = closed ? n : n - 1;
  for (let i = 0; i < segs; i++) {
    const a = at(i), b = at(i + 1), d = Math.sqrt(dist(a, b));
    const ta = a.c ? null : tangent(at(i - 1), a, b), tb = b.c ? null : tangent(a, b, at(i + 2));
    const line = { x: (b.x - a.x) / 3, y: (b.y - a.y) / 3 };
    const c1 = ta ? { x: a.x + ta.x * d / 3, y: a.y + ta.y * d / 3 } : { x: a.x + line.x, y: a.y + line.y };
    const c2 = tb ? { x: b.x - tb.x * d / 3, y: b.y - tb.y * d / 3 } : { x: b.x - line.x, y: b.y - line.y };
    const k = Math.max(2, Math.ceil(dist(a, b) / step));
    for (let j = 0; j < k; j++) {
      const t = j / k, u = 1 - t;
      out.push({
        x: u * u * u * a.x + 3 * u * u * t * c1.x + 3 * u * t * t * c2.x + t * t * t * b.x,
        y: u * u * u * a.y + 3 * u * u * t * c1.y + 3 * u * t * t * c2.y + t * t * t * b.y,
        c: j === 0 && a.c,
      });
    }
  }
  if (!closed) out.push({ ...p[n - 1] });
  return out;
}

function poly(points, dx = 0, dy = 0) {
  const path = new Path2D();
  points.forEach((q, i) => { i ? path.lineTo(q.x + dx, q.y + dy) : path.moveTo(q.x + dx, q.y + dy); });
  path.closePath();
  return path;
}

function outside(points, dx, dy) {
  const path = new Path2D();
  path.rect(-BIG, -BIG, BIG * 2, BIG * 2);
  path.addPath(poly(points, dx, dy));
  return path;
}

function area(points) {
  let a = 0;
  points.forEach((q, i) => { const r = points[(i + 1) % points.length]; a += q.x * r.y - r.x * q.y; });
  return a / 2;
}

function normals(points, closed) {
  const n = points.length, sign = closed && area(points) < 0 ? -1 : 1;
  return points.map((q, i) => {
    const a = points[closed ? (i - 2 + n) % n : Math.max(0, i - 1)], b = points[closed ? (i + 2) % n : Math.min(n - 1, i + 1)];
    const l = dist(a, b) || 1;
    return { x: (b.y - a.y) / l * sign, y: -(b.x - a.x) / l * sign };
  });
}

function xf({ x = 0, y = 0, s = 1, sx = 1, sy = 1, r = 0, ox = 0, oy = 0 } = {}) {
  const c = Math.cos(r * Math.PI / 180), k = Math.sin(r * Math.PI / 180);
  const f = q => {
    const u = (q.x - ox) * s * sx, v = (q.y - oy) * s * sy;
    return { x: ox + x + u * c - v * k, y: oy + y + u * k + v * c, c: q.c };
  };
  return d => P(d).map(f);
}

function lerpWidth(ws, t) {
  const f = t * (ws.length - 1), i = Math.min(ws.length - 2, Math.floor(f)), k = f - i;
  const e = k * k * (3 - 2 * k);
  return ws[i] * (1 - e) + ws[i + 1] * e;
}

function ribbon(spine, widths, step = 4) {
  const c = curve(spine, false, step), n = normals(c, false), L = [], R = [];
  c.forEach((q, i) => {
    const w = lerpWidth(widths, i / (c.length - 1)) / 2;
    L.push({ x: q.x + n[i].x * w, y: q.y + n[i].y * w });
    R.push({ x: q.x - n[i].x * w, y: q.y - n[i].y * w });
  });
  return [...L, ...R.reverse()];
}

function jag(d, amp, step, seed, from = 0, to = 1) {
  const c = curve(d, true, 2), n = normals(c, true), r = rng(seed), out = [];
  let next = 0, run = 0;
  c.forEach((q, i) => {
    const t = i / c.length;
    if (t < from || t > to) { out.push(q); return; }
    run += i ? dist(q, c[i - 1]) : 0;
    if (run < next) return;
    next = run + step * (0.4 + r());
    const k = (r() - 0.45) * amp * 2;
    out.push({ x: q.x + n[i].x * k, y: q.y + n[i].y * k, c: true });
  });
  return out;
}

class Art {
  constructor(seed = 7) {
    this.canvas = document.createElement("canvas");
    this.canvas.width = W * S; this.canvas.height = H * S;
    this.g = this.canvas.getContext("2d", { willReadFrequently: true });
    this.g.scale(S, S);
    this.g.lineJoin = "round";
    this.r = rng(seed);
    this.light = { x: -0.8, y: -0.6 };
  }

  frame(s, ox = 443, oy = 1768, dx = 0) { this.g.translate(ox + dx, oy); this.g.scale(s, s); this.g.translate(-ox, -oy); }

  fill(path, color, mode = "source-over", alpha = 1, rule = "nonzero") {
    const g = this.g;
    g.save(); g.globalCompositeOperation = mode; g.globalAlpha = alpha; g.fillStyle = color; g.fill(path, rule); g.restore();
  }

  contour(points, w, color = INK, closed = true) {
    const n = normals(points, closed), g = this.g, m = points.length;
    g.save(); g.fillStyle = color; g.beginPath();
    let phase = this.r() * 9;
    const width = i => {
      const away = -(n[i].x * this.light.x + n[i].y * this.light.y);
      const wob = 0.12 * Math.sin(i * 0.11 + phase) + 0.08 * Math.sin(i * 0.037 + phase * 2);
      const end = closed ? 1 : Math.min(1, Math.min(i, m - 1 - i) / (m * 0.22) + 0.12);
      return w * (0.72 + 0.42 * Math.max(-0.5, away) + wob) * end;
    };
    const L = [], R = [];
    points.forEach((q, i) => {
      const k = width(i) / 2;
      L.push([q.x + n[i].x * k, q.y + n[i].y * k]); R.push([q.x - n[i].x * k, q.y - n[i].y * k]);
    });
    const ring = a => { a.forEach(([x, y], i) => { i ? g.lineTo(x, y) : g.moveTo(x, y); }); g.closePath(); };
    if (closed) { ring(L); ring(R.reverse()); g.fill("evenodd"); } else { ring([...L, ...R.reverse()]); g.fill(); }
    if (closed) {
      g.lineWidth = w * 0.5; g.strokeStyle = color; g.stroke(poly(points));
    }
    g.restore();
  }

  stroke(d, w, { color = INK, taper = [0.05, 0.05], alpha = 1, mode = "source-over" } = {}) {
    const c = curve(d, false, 2), n = normals(c, false), m = c.length - 1, L = [], R = [];
    c.forEach((q, i) => {
      const t = i / m;
      const a = Math.min(1, t / Math.max(0.001, 0.5) * (1 - taper[0]) + taper[0]), b = Math.min(1, (1 - t) / 0.5 * (1 - taper[1]) + taper[1]);
      const k = w / 2 * Math.sin(Math.min(a, b) * Math.PI / 2);
      L.push({ x: q.x + n[i].x * k, y: q.y + n[i].y * k }); R.push({ x: q.x - n[i].x * k, y: q.y - n[i].y * k });
    });
    this.fill(poly([...L, ...R.reverse()]), color, mode, alpha);
  }

  strokes(list, w, o) { for (const d of list) this.stroke(d, w * (0.85 + this.r() * 0.3), o); }

  hatch(points, { n = 26, len = [10, 34], w = 3.4, color, dir = null, span = 0.25 }) {
    const nm = normals(points, true), r = this.r;
    let tries = 0, made = 0;
    while (made < n && tries++ < n * 14) {
      const i = Math.floor(r() * points.length), away = -(nm[i].x * this.light.x + nm[i].y * this.light.y);
      if (away < span) continue;
      made++;
      const l = len[0] + r() * (len[1] - len[0]), q = points[i];
      const d = dir ? { x: dir[0], y: dir[1] } : { x: -nm[i].x, y: -nm[i].y };
      const j = (r() - 0.5) * 0.7, dx = d.x * Math.cos(j) - d.y * Math.sin(j), dy = d.x * Math.sin(j) + d.y * Math.cos(j);
      this.stroke([{ x: q.x - dx * 6, y: q.y - dy * 6 }, { x: q.x + dx * l * 0.5 + dy * 3, y: q.y + dy * l * 0.5 - dx * 3 }, { x: q.x + dx * l, y: q.y + dy * l }], w, { color, taper: [1, 0], mode: "multiply" });
    }
  }

  part(d, o = {}) {
    const pts = o.raw ? d : curve(d, true, 3), g = this.g, path = poly(pts);
    const {
      fill = "#888", shade = "#8f6f73", dark = null, cast = [13, 10], rim = [5, 3], rimColor = "#ffb65a", rimAlpha = 0.8,
      line = 5, ink = INK, folds = [], deep = [], lights = [], paint = [], lines = [], creases = [], fur = null, speck = null, hatch = null, grad = null, shapes = [], inner = null,
    } = o;
    g.save(); g.clip(path);
    this.fill(path, fill);
    if (grad) {
      const [x0, y0, x1, y1, ...stops] = grad, gr = g.createLinearGradient(x0, y0, x1, y1);
      stops.forEach((c, i) => { gr.addColorStop(i / (stops.length - 1), c); });
      this.fill(path, gr);
    }
    for (const [pd, color] of paint) this.fill(poly(Array.isArray(pd) && pd.length && pd[0].x !== undefined ? pd : curve(pd)), color);
    if (speck) this.speckle(pts, speck);
    if (shade) {
      if (cast) this.fill(outside(pts, -cast[0], -cast[1]), shade, "multiply", 1, "evenodd");
      for (const s of shapes) this.fill(poly(curve(s)), shade, "multiply");
      for (const f of folds) this.fold(f, shade);
      for (const c of creases) this.creases(...c, shade, dark);
      if (hatch) this.hatch(pts, { color: shade, ...hatch });
      if (fur) this.pelt(pts, { shade, ...fur });
    }
    if (dark) {
      if (cast) this.fill(outside(pts, -cast[0] * 0.36, -cast[1] * 0.36), dark, "multiply", 0.8, "evenodd");
      for (const f of deep) this.fold(f, dark);
    }
    for (const [ld, color, w = 6, alpha = 1] of lights) this.stroke(ld, w, { color, alpha });
    if (rim) this.fill(outside(pts, rim[0], rim[1]), rimColor, "source-over", rimAlpha, "evenodd");
    if (inner) inner(this);
    g.restore();
    for (const [ld, w = 3] of lines) this.stroke(ld, w, { color: ink });
    if (line) this.contour(pts, line, ink);
    return pts;
  }

  creases([x, y], angle, spread, n, len, w, color, dark = null) {
    const r = this.r;
    for (let i = 0; i < n; i++) {
      const a = (angle + (n > 1 ? (i / (n - 1) - 0.5) * spread : 0) + (r() - 0.5) * spread * 0.16) * Math.PI / 180, l = len * (0.55 + r() * 0.6), k = w * (0.6 + r() * 0.7);
      const ux = Math.cos(a), uy = Math.sin(a), b = (r() - 0.5) * 0.24 * l, o = 8 + r() * 14;
      const s = { x: x + ux * o, y: y + uy * o }, m = { x: s.x + ux * l * 0.45 - uy * b, y: s.y + uy * l * 0.45 + ux * b }, e = { x: s.x + ux * l, y: s.y + uy * l };
      const wide = { x: m.x - uy * k * 0.55, y: m.y + ux * k * 0.55 }, thin = { x: m.x + uy * k * 0.35, y: m.y - ux * k * 0.35 };
      const elbow = { x: m.x + ux * l * 0.22 - uy * k * 0.1, y: m.y + uy * l * 0.22 + ux * k * 0.1 };
      this.fill(poly(curve([{ ...s, c: true }, thin, { ...e, c: true }, { ...elbow }, { ...wide, c: true }])), color, "multiply");
      if (dark && r() > 0.35) this.stroke([s, { x: (s.x + thin.x) / 2, y: (s.y + thin.y) / 2 }, { x: thin.x + ux * l * 0.15, y: thin.y + uy * l * 0.15 }], k * 0.34, { color: dark, taper: [0.6, 0], mode: "multiply" });
    }
  }

  fold(f, color) {
    if (Array.isArray(f) && typeof f[1] === "number") this.stroke(f[0], f[1], { color, taper: f[2] ?? [0, 0], mode: "multiply" });
    else this.fill(poly(curve(f)), color, "multiply");
  }

  pelt(pts, { n = 90, dir = [0.3, 1], len = [12, 26], w = 3, shade, light = null, jitter = 0.5 }) {
    const xs = pts.map(q => q.x), ys = pts.map(q => q.y), r = this.r;
    const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
    for (let i = 0; i < n; i++) {
      const x = x0 + r() * (x1 - x0), y = y0 + r() * (y1 - y0);
      const d = typeof dir === "function" ? dir(x, y) : dir, h = Math.hypot(...d) || 1, j = (r() - 0.5) * jitter;
      const ux = (d[0] * Math.cos(j) - d[1] * Math.sin(j)) / h, uy = (d[0] * Math.sin(j) + d[1] * Math.cos(j)) / h, l = len[0] + r() * (len[1] - len[0]);
      const lit = light && r() < 0.42;
      this.stroke([{ x, y }, { x: x + ux * l * 0.5 + uy * 2, y: y + uy * l * 0.5 - ux * 2 }, { x: x + ux * l, y: y + uy * l }], w * (0.7 + r() * 0.6), { color: lit ? light : shade, taper: [0.8, 0], mode: lit ? "source-over" : "multiply", alpha: lit ? 0.7 : 0.75 });
    }
  }

  speckle(pts, { n = 40, size = [2, 9], colors = ["#6b4a34"], alpha = 0.5, flat = 0.5 }) {
    const xs = pts.map(q => q.x), ys = pts.map(q => q.y), r = this.r;
    const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
    for (let i = 0; i < n; i++) {
      const x = x0 + r() * (x1 - x0), y = y0 + r() * (y1 - y0), z = size[0] + r() ** 2.4 * (size[1] - size[0]), a = r() * 6.28, k = 5 + Math.floor(r() * 4);
      const blob = Array.from({ length: k }, (_, j) => {
        const t = j / k * 6.28, m = z * (0.45 + r() * 0.75);
        const u = Math.cos(t) * m, v = Math.sin(t) * m * flat;
        return { x: x + u * Math.cos(a) - v * Math.sin(a), y: y + u * Math.sin(a) + v * Math.cos(a), c: true };
      });
      this.fill(poly(blob), colors[Math.floor(r() * colors.length)], "source-over", alpha * (0.5 + r() * 0.5));
    }
  }

  lock(spine, widths, o = {}) {
    const pts = ribbon(spine, widths), base = P(spine);
    const strands = o.strands ?? 2, fill = o.fill, lines = [];
    const c = curve(base, false, 6), n = normals(c, false);
    for (let i = 0; i < strands; i++) {
      const off = ((i + 1) / (strands + 1) - 0.5) * 0.9, a = Math.floor(c.length * (0.04 + this.r() * 0.2)), b = Math.floor(c.length * (0.66 + this.r() * 0.3));
      const seg = c.slice(a, b).map((q, j) => ({ x: q.x + n[a + j].x * widths[1] * off * (1 - j / (b - a) * 0.6), y: q.y + n[a + j].y * widths[1] * off * (1 - j / (b - a) * 0.6) }));
      if (seg.length > 3) lines.push([seg.filter((_, j) => j % 3 === 0 || j === seg.length - 1), o.strandW ?? 2.4]);
    }
    return this.part(pts, { raw: true, fill, line: 3.6, cast: [6, 4], rim: [3, 1.5], ...o, lines });
  }

  tufts(points, { len = [10, 22], every = 9, w = 6, color, dir = null, from = 0, to = 1, lean = 0.7, ink = null }) {
    const n = normals(points, true), r = this.r;
    let run = 0, next = 0;
    points.forEach((q, i) => {
      if (i) run += dist(q, points[i - 1]);
      const t = i / points.length;
      if (t < from || t > to || run < next) return;
      next = run + every * (0.6 + r() * 0.8);
      const a = points[(i + 2) % points.length], l0 = dist(a, q) || 1, tx = (a.x - q.x) / l0, ty = (a.y - q.y) / l0;
      const l = len[0] + r() * (len[1] - len[0]), dx = dir ? dir[0] : n[i].x + tx * lean, dy = dir ? dir[1] : n[i].y + ty * lean;
      const spike = [{ x: q.x - dx * 7, y: q.y - dy * 7 }, { x: q.x + dx * l * 0.5, y: q.y + dy * l * 0.5 - 1 }, { x: q.x + dx * l, y: q.y + dy * l }];
      if (ink) this.stroke(spike, w + 4, { color: ink, taper: [1, 0] });
      this.stroke(spike, w, { color, taper: [1, 0] });
    });
  }

  finish({ warm = 1, grain = 1 } = {}) {
    const w = this.canvas.width, h = this.canvas.height, img = this.g.getImageData(0, 0, w, h), d = img.data;
    const mask = new Uint8Array(w * h);
    for (let i = 0; i < mask.length; i++) mask[i] = d[i * 4 + 3];
    const r = rng(99), cell = 6, cw = Math.ceil(w / cell) + 2, ch = Math.ceil(h / cell) + 2;
    const coarse = new Float32Array(cw * ch).map(() => r());
    const soft = (x, y) => {
      const u = x / cell, v = y / cell, i = u | 0, j = v | 0, a = u - i, b = v - j;
      const k = j * cw + i;
      return (coarse[k] * (1 - a) + coarse[k + 1] * a) * (1 - b) + (coarse[k + cw] * (1 - a) + coarse[k + cw + 1] * a) * b;
    };
    const reach = 13;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = y * w + x, k = i * 4;
      if (!mask[i]) continue;
      let lit = 0;
      if (warm) for (let s = 2; s <= reach; s += 2) {
        const xx = x - s, yy = y - (s >> 1);
        if (xx < 0 || yy < 0 || mask[yy * w + xx] < 90) { lit = 1 - (s - 2) / reach; break; }
      }
      const n = 1 + ((soft(x, y) - 0.5) * 0.17 + (r() - 0.5) * 0.1) * grain;
      const side = 1.06 - 0.2 * Math.max(0, x / w - 0.35), tint = [1.05 * side, 1.0 * side, 0.9 * side + 0.02];
      for (let c = 0; c < 3; c++) d[k + c] = Math.min(255, d[k + c] * n * tint[c]);
      if (lit) {
        const a = lit * 0.72 * warm, tone = [255, 178, 74];
        const lum = (d[k] + d[k + 1] + d[k + 2]) / 765;
        for (let c = 0; c < 3; c++) d[k + c] = d[k + c] * (1 - a) + tone[c] * (0.62 + lum * 0.5) * a;
      }
    }
    this.g.putImageData(img, 0, 0);
    const out = document.createElement("canvas");
    out.width = W; out.height = H;
    const o = out.getContext("2d");
    o.imageSmoothingQuality = "high";
    o.drawImage(this.canvas, 0, 0, W, H);
    return out;
  }
}

Object.assign(globalThis, { Art, P, curve, poly, ribbon, xf, jag, rng, normals, INK, W, H });

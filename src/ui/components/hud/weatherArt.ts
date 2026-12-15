import type { Shelter } from "../../../game/presentation/crowdShelter";
import type { Weather } from "../../../game/rules/weather";
import { seededRandom } from "../../../game/presentation/layered/looks";

interface Particle {
  x: number;
  y: number;
  depth: number;
  phase: number;
  opacity: number;
  onset: number;
}

type Paint = (
  ctx: CanvasRenderingContext2D,
  p: Particle,
  seconds: number
) => void;

export interface Atmosphere {
  shelter?: Shelter;
  light: string;
  color: string;
  count: number;
  paint: Paint;
}

const wrap = (value: number, span: number) => ((value % span) + span) % span;

function rain(slant: number): Paint {
  return (ctx, p, seconds) => {
    const fall = seconds * (1.3 + p.depth) + p.phase;
    const cycle = Math.floor(fall);
    const age = fall - cycle;
    const { width, height } = ctx.canvas;
    const distance = Math.max(0, 0.84 - age) * 260;
    const x = wrap(p.x * width + cycle * 173 + distance * slant, width);
    const y = wrap(p.y * height + cycle * 97 - distance, height);
    ctx.globalAlpha = p.opacity * (0.21 + p.depth * 0.48);
    if (age >= 0.84) {
      const splash = (age - 0.84) / 0.16;
      const lift = Math.sin(splash * Math.PI) * 3;
      ctx.fillRect(x - splash * 5, y - lift, 2, 1);
      ctx.fillRect(x + splash * 5, y - lift, 2, 1);
      return;
    }
    const length = 6 + p.depth * 11;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + length * slant, y - length);
    ctx.stroke();
  };
}

function snow(wind: number): Paint {
  return (ctx, p, seconds) => {
    const { width, height } = ctx.canvas;
    const drift = Math.sin(seconds * 1.5 + p.phase * 2 * Math.PI);
    const travel = seconds * (19 + p.depth * 40);
    const x = wrap(p.x * width - travel * wind + drift * 12, width);
    const y = wrap(p.y * height + travel, height);
    const size = 1 + p.depth * 2;
    ctx.globalAlpha = p.opacity * (0.38 + p.depth * 0.48 + drift * 0.12);
    ctx.fillRect(x, y, size, size);
    if (p.depth <= 0.85) return;
    ctx.fillRect(x - 1, y + 1, size + 2, 1);
    ctx.fillRect(x + 1, y - 1, 1, size + 2);
  };
}

const gust: Paint = (ctx, p, seconds) => {
  const { width, height } = ctx.canvas;
  const travel = seconds * (190 + p.depth * 220);
  const x = wrap(p.x * width + travel, width + 80) - 80;
  const curl = Math.sin(seconds * 3 + p.phase * 2 * Math.PI) * 9;
  const y = p.y * height + curl;
  const end = x + 36 + 42 * p.depth;
  ctx.globalAlpha = p.opacity * (0.2 + p.depth * 0.42);
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.bezierCurveTo(x + 26, y + curl, end - 14, y - curl, end, y);
  ctx.moveTo(x + 12, y + 5);
  ctx.quadraticCurveTo(x + 20, y + 5 + curl / 2, x + 36, y + 5);
  ctx.stroke();
};

function motes(across: number, rise: number): Paint {
  return (ctx, p, seconds) => {
    const { width, height } = ctx.canvas;
    const travel = seconds * (0.5 + p.depth);
    const phase = travel + p.phase * 2 * Math.PI;
    const x = wrap(p.x * width + travel * across + Math.sin(phase) * 6, width);
    const y = wrap(p.y * height - travel * rise, height);
    const size = 1 + p.depth * 2;
    ctx.globalAlpha = p.opacity * (0.25 + 0.23 * Math.cos(phase)) * p.depth;
    ctx.fillRect(x, y, size, size);
  };
}

const shower: Atmosphere = {
  shelter: "rain",
  light: "linear-gradient(#102b5159, #2152751a 65%, #13284438)",
  color: "#bdeaff",
  count: 160,
  paint: rain(0.28),
};
const storm = {
  ...shower,
  light: "linear-gradient(#0b143e88, #17365b33 65%, #07193355)",
  count: 200,
  paint: rain(0.78),
};
const flakes: Atmosphere = {
  shelter: "snow",
  light: "radial-gradient(ellipse, #c0e8ff09 30%, #b4e1ff52)",
  color: "#f5fdff",
  count: 112,
  paint: snow(0.17),
};
const breeze = {
  light: "linear-gradient(110deg, #bedcc633, transparent 65%)",
  color: "#ecffe7",
  count: 14,
  paint: gust,
};
const heat = {
  light: "linear-gradient(#ff782433, transparent 48%, #ff561247)",
  color: "#ffcc66",
  count: 64,
  paint: motes(2, 28),
};
const haze = {
  light: "linear-gradient(160deg, #ccc8a555, #98978617 48%, #a4a28759)",
  color: "#ebddac",
  count: 56,
  paint: motes(21, 3),
};
const fumes = {
  light: "linear-gradient(transparent 25%, #9db62817 60%, #a7c23454)",
  color: "#deff67",
  count: 48,
  paint: motes(0, 15),
};

export const atmosphere: Record<Weather, Atmosphere | null> = {
  Nice: null,
  Normal: null,
  "A Normal Day": null,
  "No More Disgusting Than Usual": null,
  Rain: { ...shower, count: 100 },
  "Pouring Rain": shower,
  "Sudden Downpour": shower,
  "Tropical Storm": storm,
  "A Stormy Night": storm,
  Snow: flakes,
  Blizzard: {
    ...flakes,
    light: "radial-gradient(ellipse, #9ad5ff15 25%, #c3e8ff80)",
    count: 196,
    paint: snow(1.15),
  },
  Wind: breeze,
  "Howling Winds": { ...breeze, count: 26 },
  Smog: haze,
  "Clouds of Smog": haze,
  "Spilt Sewage": { ...fumes, color: "#dbbb51", paint: motes(14, 1) },
  "Unbearable Stench": fumes,
  "It's Getting Warm": { ...heat, count: 32 },
  "Underground Heatwave": heat,
  "Sweltering Heat": { ...heat, shelter: "sun" },
  "Very Sunny": {
    shelter: "sun",
    light:
      "linear-gradient(118deg, #ffdb7080, #ffed9222 22%, transparent 23% 26%, #ffed9222 27%, transparent 48%), radial-gradient(ellipse at 10% 0%, #fff8ac66, transparent 65%)",
    color: "#fff6ac",
    count: 40,
    paint: motes(6, -6),
  },
};

const capacity = Math.max(...Object.values(atmosphere).map((art) => art?.count ?? 0));

export function particlePainter(ctx: CanvasRenderingContext2D) {
  const random = seededRandom("pitch-weather");
  const particles = Array.from({ length: capacity }, (_, i) => ({
    x: random(),
    y: random(),
    depth: random(),
    phase: random(),
    opacity: 1,
    onset: ((i * 0.618) % 1) * 0.8,
  }));
  return (art: Atmosphere | null, seconds: number, strength: number) => {
    if (!art || strength <= 0) return;
    const { width, height } = ctx.canvas;
    ctx.fillStyle = art.color;
    ctx.strokeStyle = art.color;
    const count = art.count * Math.min(1, (width * height) / (900 * 500));
    for (let i = 0; i < count; i++) {
      const p = particles[i];
      if (!p) continue;
      p.opacity = Math.min(1, (strength - p.onset) * 5);
      if (p.opacity > 0) art.paint(ctx, p, seconds);
    }
  };
}

import type { GroundSprite } from "./groundMotion";

export type Shelter = "rain" | "snow" | "sun";

const colours = {
  rain: ["#1e5277", "#53a7b3"],
  snow: ["#c2e0ed", "#f7ffff"],
  sun: ["#c74b28", "#ffe4a0"],
} as const;

export function shelterSpots(sprites: readonly GroundSprite[]) {
  const fans = sprites.filter((s) => s.pose === "cheer" || s.pose === "scarf");
  const seats = fans.length > 10 ? [2, 8, 17, 24, 27, 33, 39] : [0, 3, 4, 7];
  return fans.filter((_, i) => seats.includes(i)).map(({ x, y, scale }, i) => ({
    x,
    y: y - 45 * scale,
    scale: scale * (i % 2 ? 1 : 1.12),
    delay: 500 + (i * 593) % 1300,
  }));
}

function rim(i: number) {
  const angle = (i * Math.PI) / 5;
  return { x: 32 + Math.cos(angle) * 30, y: 29 + Math.sin(angle) * 13 };
}

export function drawShelter(ctx: CanvasRenderingContext2D, kind: Shelter) {
  ctx.fillStyle = "#49302a";
  ctx.fillRect(30, 30, 4, 30);
  ctx.fillStyle = "#ffcf75";
  ctx.fillRect(30, 30, 1, 30);
  ctx.strokeStyle = "#22162760";
  for (let i = 5; i < 15; i++) {
    const a = rim(i);
    const b = rim(i + 1);
    ctx.beginPath();
    ctx.moveTo(32, 6);
    ctx.quadraticCurveTo(a.x, 10, a.x, a.y);
    ctx.quadraticCurveTo((a.x + b.x) / 2, (a.y + b.y) / 2 - 5, b.x, b.y);
    ctx.quadraticCurveTo(b.x, 10, 32, 6);
    ctx.fillStyle = colours[kind][i % 2 ? 0 : 1];
    ctx.fill();
    ctx.stroke();
  }
  shadeCanopy(ctx);
}

function shadeCanopy(ctx: CanvasRenderingContext2D) {
  const shade = ctx.createLinearGradient(22, 6, 40, 43);
  shade.addColorStop(0, "#ffffdd70");
  shade.addColorStop(0.45, "#fff0");
  shade.addColorStop(1, "#10142c94");
  ctx.fillStyle = shade;
  ctx.beginPath();
  ctx.moveTo(2, 29);
  ctx.bezierCurveTo(2, -2, 62, -2, 62, 29);
  ctx.bezierCurveTo(54, 43, 10, 43, 2, 29);
  ctx.fill();
  ctx.fillStyle = "#54352a";
  ctx.fillRect(30, 2, 4, 6);
}

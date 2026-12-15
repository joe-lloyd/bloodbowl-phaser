import { type Atmosphere, particlePainter } from "./weatherArt";

const CHANGE_SECONDS = 2.4;

export class WeatherTransition {
  previous: Atmosphere | null = null;
  next: Atmosphere | null = null;
  progress = 1;
  private start = 0;

  advance(seconds: number, target: Atmosphere | null) {
    if (target !== this.next) {
      this.previous = this.next;
      this.next = target;
      this.start = seconds;
      this.progress = 0;
    }
    if (this.progress === 1) return;
    const t = Math.min(1, (seconds - this.start) / CHANGE_SECONDS);
    this.progress = t * t * (3 - 2 * t);
    if (this.progress === 1) this.previous = null;
  }
}

export function weatherPainter(
  canvas: HTMLCanvasElement,
  previous: HTMLElement,
  next: HTMLElement
) {
  const draw = paintConditions(canvas);
  const weather = new WeatherTransition();
  return (seconds: number, target: Atmosphere | null) => {
    const changed = target !== weather.next;
    const moving = changed || weather.progress < 1;
    weather.advance(seconds, target);
    if (changed) {
      previous.style.background = weather.previous?.light ?? "";
      next.style.background = target?.light ?? "";
    }
    if (moving) blendLight(previous, next, weather.progress);
    draw(seconds, weather);
    return weather.progress === 1;
  };
}

function blendLight(previous: HTMLElement, next: HTMLElement, progress: number) {
  previous.style.opacity = String(1 - progress);
  next.style.opacity = String(progress);
  if (progress === 1) previous.style.background = "";
}

function paintConditions(canvas: HTMLCanvasElement) {
  const ctx = canvas.getContext("2d");
  const paint = ctx ? particlePainter(ctx) : null;
  return (seconds: number, weather: WeatherTransition) => {
    ctx?.clearRect(0, 0, canvas.width, canvas.height);
    paint?.(weather.previous, seconds, 1 - weather.progress);
    paint?.(weather.next, seconds, weather.progress);
  };
}

import { useEffect, useRef, useState } from "react";
import type { IEventBus } from "../../../services/EventBus";
import { ServiceContainer } from "../../../services/ServiceContainer";
import { GamePhase, SubPhase } from "../../../types/GameState";
import { GameEventNames } from "../../../types/events";
import { useEventBus } from "../../hooks/useEventBus";
import { useMediaQuery } from "../../hooks/useMediaQuery";
import { useFrameClock } from "../common/portraitSheet";
import { type Atmosphere, atmosphere, weatherPainter } from "./weatherArt";

const FPS = 24;
const MAX_PIXELS = 960 * 540;

function fitSurface(surface: HTMLCanvasElement) {
  const { clientWidth: width, clientHeight: height } = surface;
  if (!width || !height) return;
  const scale = Math.min(1, Math.sqrt(MAX_PIXELS / (width * height)));
  surface.width = Math.floor(width * scale);
  surface.height = Math.floor(height * scale);
}

function currentWeather() {
  if (!ServiceContainer.isInitialized()) return null;
  const state = ServiceContainer.getInstance().gameService.getState();
  if (state.phase === GamePhase.GAME_OVER || state.subPhase === SubPhase.INTRO)
    return null;
  return atmosphere[state.weather];
}

export function PitchWeather({ eventBus }: { eventBus: IEventBus }) {
  const [art, setArt] = useState(currentWeather);
  const refresh = () => {
    setArt(currentWeather());
  };
  useEventBus(eventBus, GameEventNames.UI_PitchReady, refresh);
  useEventBus(eventBus, GameEventNames.WeatherChanged, refresh);
  useEventBus(eventBus, GameEventNames.GameStateRestored, refresh);
  useEventBus(eventBus, GameEventNames.PhaseChanged, refresh);

  const reduced = useMediaQuery("(prefers-reduced-motion: reduce)");
  if (!art) return null;
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute inset-0"
      style={{ background: art.light }}
    >
      {!reduced && <WeatherCanvas art={art} />}
    </div>
  );
}

function WeatherCanvas({ art }: { art: Atmosphere }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const paint = useRef<ReturnType<typeof weatherPainter> | null>(null);
  useEffect(() => {
    const surface = canvas.current;
    if (!surface) return;
    paint.current = weatherPainter(surface, art);
    const resize = new ResizeObserver(() => {
      fitSurface(surface);
    });
    resize.observe(surface);
    return () => {
      resize.disconnect();
      paint.current = null;
    };
  }, [art]);
  useFrameClock(true, FPS, (tick) => {
    paint.current?.(tick / FPS);
  });

  return <canvas ref={canvas} className="block h-full w-full" />;
}

import { pitchSpeed } from "../../../game/presentation/pitchSpeed";
import { useEffect, useRef, useState } from "react";
import type { IEventBus } from "../../../services/EventBus";
import { ServiceContainer } from "../../../services/ServiceContainer";
import { GamePhase, SubPhase } from "../../../types/GameState";
import { GameEventNames } from "../../../types/events";
import { useEventBus } from "../../hooks/useEventBus";
import { useMediaQuery } from "../../hooks/useMediaQuery";
import { useFrameClock } from "../common/portraitSheet";
import { type Atmosphere, atmosphere } from "./weatherArt";
import { weatherPainter } from "./weatherTransition";

const FPS = 24;
const MAX_PIXELS = 960 * 540;

function fitSurface(surface: HTMLCanvasElement) {
  const { clientWidth: width, clientHeight: height } = surface;
  if (!width || !height) return;
  const scale = Math.min(1, Math.sqrt(MAX_PIXELS / (width * height)));
  surface.width = Math.floor(width * scale);
  surface.height = Math.floor(height * scale);
}

function usePitchWeather(eventBus: IEventBus) {
  const [sky, setSky] = useState<Atmosphere | "clearing" | null>(null);
  const show = (next: Atmosphere | null) => {
    setSky((current) => next ?? (current ? "clearing" : null));
    eventBus.emit(GameEventNames.UI_PitchWeather, { shelter: next?.shelter ?? null });
  };
  const refresh = () => {
    if (!ServiceContainer.isInitialized()) return;
    const service = ServiceContainer.getInstance().gameService;
    const state = service.getState();
    if (state.phase === GamePhase.GAME_OVER) show(null);
    else if (state.subPhase !== SubPhase.INTRO && !service.isKickoffTableResolving())
      show(atmosphere[state.weather]);
  };
  useEventBus(eventBus, GameEventNames.UI_WeatherRevealed, () => {
    const state = ServiceContainer.getInstance().gameService.getState();
    show(atmosphere[state.weather]);
  });
  useEventBus(eventBus, GameEventNames.UI_PitchReady, refresh);
  useEventBus(eventBus, GameEventNames.WeatherChanged, refresh);
  useEventBus(eventBus, GameEventNames.KickoffResult, refresh);
  useEventBus(eventBus, GameEventNames.GameStateRestored, refresh);
  useEventBus(eventBus, GameEventNames.PhaseChanged, refresh);
  return { sky, onClear: () => { setSky(null); } };
}

export function PitchWeather({ eventBus }: { eventBus: IEventBus }) {
  const { sky, onClear } = usePitchWeather(eventBus);
  const reduced = useMediaQuery("(prefers-reduced-motion: reduce)");
  if (!sky || (reduced && sky === "clearing")) return null;
  const art = sky === "clearing" ? null : sky;
  return reduced ? (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute inset-0"
      style={{ background: art?.light }}
    />
  ) : (
    <WeatherCanvas art={art} onClear={onClear} />
  );
}

function WeatherCanvas({ art, onClear }: { art: Atmosphere | null; onClear: () => void }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const previous = useRef<HTMLDivElement>(null);
  const next = useRef<HTMLDivElement>(null);
  const paint = useRef<ReturnType<typeof weatherPainter> | null>(null);
  useEffect(() => {
    const surface = canvas.current;
    if (!surface || !previous.current || !next.current) return;
    paint.current = weatherPainter(surface, previous.current, next.current);
    const resize = new ResizeObserver(() => {
      fitSurface(surface);
    });
    resize.observe(surface);
    return () => {
      resize.disconnect();
      paint.current = null;
    };
  }, []);
  const elapsed = useRef(0);
  useFrameClock(true, FPS, () => {
    if (document.hidden || pitchSpeed() === 0) return;
    elapsed.current += pitchSpeed() / FPS;
    const settled = paint.current?.(elapsed.current, art);
    if (settled && !art) onClear();
  });

  return (
    <div aria-hidden="true" className="pointer-events-none absolute inset-0">
      <div ref={previous} className="absolute inset-0" />
      <div ref={next} className="absolute inset-0" />
      <canvas ref={canvas} className="absolute inset-0 block h-full w-full" />
    </div>
  );
}

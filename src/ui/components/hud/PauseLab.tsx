import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { type EventBus } from "../../../services/EventBus";
import { startPlay } from "../../../game/presentation/labTurns";
import { GameEventNames } from "../../../types/events";
import { diceTakeOff, pitchStopped } from "../../../game/presentation/diceFlight";
import { SandboxOverlay } from "./SandboxOverlay";
import { SoundToggle } from "./SoundToggle";
import { labSettings, pauseChoices, pausePlays, playKey } from "../../../game/presentation/pauseLab";
import { pitchSpeed, watchPitchSpeed } from "../../../game/presentation/pitchSpeed";
import { useEventBus } from "../../hooks/useEventBus";
import { HudButton, Panel, PanelHeader } from "../componentWarehouse/HudKit";

type Lab = NonNullable<ReturnType<typeof labSettings>>;

function SpeedTrack() {
  const ball = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const motion = ball.current?.animate([{ left: "0%" }, { left: "100%" }], {
      duration: 1300, iterations: Infinity, direction: "alternate",
    });
    if (!motion) return;
    const sync = () => { motion.playbackRate = pitchSpeed(); };
    sync();
    const stop = watchPitchSpeed(sync);
    return () => { stop(); motion.cancel(); };
  }, []);
  return (
    <div className="relative mx-1.5 my-1 h-0.5 bg-white/20" aria-hidden="true">
      <div ref={ball} className="absolute -top-1 -ml-1.5 h-2.5 w-3 rounded-full bg-hud-gold" />
    </div>
  );
}

function Slowdown({ initial }: { initial: number }) {
  const [duration, setDuration] = useState(initial);
  const choose = (ms: number) => {
    const url = new URL(location.href);
    url.searchParams.set("pauseLab", String(ms));
    history.replaceState(history.state, "", url);
    globalThis.__rustMatch?.host.setStopDuration(ms);
    setDuration(ms);
  };
  return (
    <div>
      <div className="mb-1.5 text-hud-sm text-hud-dim">Time to stop (ms)</div>
      <div className="grid grid-cols-6 gap-1">
        {pauseChoices.map((ms) => (
          <HudButton key={ms} size="xs" aria-pressed={ms === duration}
            variant={ms === duration ? "selected" : "secondary"}
            onClick={() => { choose(ms); }}>{ms}</HudButton>
        ))}
      </div>
    </div>
  );
}

export function SandboxTools({ eventBus }: { eventBus: EventBus }) {
  const lab = labSettings();
  return lab
    ? <PauseLab eventBus={eventBus} lab={lab} />
    : <SandboxOverlay eventBus={eventBus} />;
}

function PauseLab({ eventBus, lab }: { eventBus: EventBus; lab: Lab }) {
  const speed = useSyncExternalStore(watchPitchSpeed, pitchSpeed);
  const [ready, setReady] = useState(false);
  const [started, setStarted] = useState(false);
  const stop = useRef<(() => void) | null>(null);
  useEffect(() => () => { stop.current?.(); }, []);
  const testStop = async () => {
    const release = diceTakeOff();
    stop.current = release;
    await pitchStopped();
    setTimeout(release, 1000);
  };
  const begin = () => {
    setStarted(true);
    void startPlay(eventBus, lab.play).then(setStarted);
  };
  useEventBus(eventBus, GameEventNames.ScenarioLoaded, () => { setReady(true); });
  const switchPlay = (key: string) => {
    const play = pausePlays.find((option) => playKey(option) === key);
    if (!play) return;
    const url = new URL(location.href);
    url.searchParams.set("scenario", play.scenarioId);
    url.searchParams.set("seed", String(play.seed));
    history.replaceState(history.state, "", url);
    eventBus.emit(GameEventNames.UI_LoadScenario, play);
  };
  return (
    <Panel accent="gold" className="w-full pointer-events-auto">
      <PanelHeader title="Pause lab" aside={<output aria-label="Pitch speed">{speed.toFixed(2)}×</output>} />
      <div className="flex flex-col gap-3 p-3">
        <SpeedTrack />
        <Slowdown initial={lab.duration} />
        <HudButton size="sm" disabled={!ready || speed !== 1}
          onClick={() => { void testStop(); }}>Test stop</HudButton>
        <select disabled={!ready} aria-label="Play" className="hud-field hud-field-sm" value={playKey(lab.play)}
          onChange={(e) => { switchPlay(e.target.value); }}>
          {pausePlays.map((play) => <option key={playKey(play)} value={playKey(play)}>{play.title}</option>)}
        </select>
        <p className="text-hud-sm text-hud-bone">{lab.play.hint}</p>
        <div className="flex gap-2">
          <HudButton size="sm" className="flex-1" variant="primary" disabled={!ready || started || speed !== 1}
            onClick={begin}>{lab.play.button}</HudButton>
          <HudButton size="sm" disabled={!ready} onClick={() => { switchPlay(playKey(lab.play)); }}>Reset</HudButton>
        </div>
        <details className="text-hud-sm text-hud-bone">
          <summary className="cursor-pointer text-hud-gold">Sound</summary>
          <SoundToggle showTrack={false} />
        </details>
        <a className="text-center text-hud-sm text-hud-gold underline" href="/sand-box">Back to sandbox</a>
      </div>
    </Panel>
  );
}

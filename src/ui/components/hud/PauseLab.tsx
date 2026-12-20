import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { type EventBus } from "../../../services/EventBus";
import { ServiceContainer } from "../../../services/ServiceContainer";
import { GameEventNames } from "../../../types/events";
import { diceTakeOff, pitchStopped } from "../../../game/presentation/diceFlight";
import { SandboxOverlay } from "./SandboxOverlay";
import { SoundToggle } from "./SoundToggle";
import { labSettings, pauseChoices, pausePlays } from "../../../game/presentation/pauseLab";
import { pitchSpeed, watchPitchSpeed } from "../../../game/presentation/pitchSpeed";
import { useEventBus } from "../../hooks/useEventBus";
import { HudButton, Panel, PanelHeader } from "../componentWarehouse/HudKit";

type Lab = NonNullable<ReturnType<typeof labSettings>>;

function startPlay(block: boolean): boolean {
  const game = ServiceContainer.getInstance().gameService;
  if (block) {
    const attacker = game.getPlayerAt(11, 7);
    const defender = game.getPlayerAt(10, 7);
    if (!attacker || !defender || !game.declareAction({ playerId: attacker.id, action: "block" })) return false;
    game.previewBlock(attacker.id, defender.id);
    return true;
  }
  const passer = game.getPlayerAt(4, 5);
  if (!passer || !game.declareAction({ playerId: passer.id, action: "pass" })) return false;
  void game.throwBall({ passerId: passer.id, targetX: 10, targetY: 5, hailMary: false });
  return true;
}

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
  const block = lab.play.scenarioId === "block-injury-casualty";
  useEventBus(eventBus, GameEventNames.ScenarioLoaded, () => { setReady(true); });
  const switchPlay = (seed: string) => {
    const play = pausePlays.find((option) => String(option.seed) === seed);
    if (!play) return;
    const url = new URL(location.href);
    url.searchParams.set("scenario", play.scenarioId);
    url.searchParams.set("seed", seed);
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
        <select disabled={!ready} aria-label="Play" className="hud-field hud-field-sm" value={lab.play.seed}
          onChange={(e) => { switchPlay(e.target.value); }}>
          {pausePlays.map((play) => <option key={play.seed} value={play.seed}>{play.title}</option>)}
        </select>
        <p className="text-hud-sm text-hud-bone">
          {block ? "Roll the dice, choose POW, push left and follow up. League rules add the casualty die."
            : "Choose the defender for the interception. Decline any re-rolls."}
        </p>
        <div className="flex gap-2">
          <HudButton size="sm" className="flex-1" variant="primary" disabled={!ready || started || speed !== 1}
            onClick={() => { setStarted(startPlay(block)); }}>{block ? "Start block" : "Throw pass"}</HudButton>
          <HudButton size="sm" disabled={!ready} onClick={() => { switchPlay(String(lab.play.seed)); }}>Reset</HudButton>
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

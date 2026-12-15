import { useEffect, useId, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import type { EventBus } from "../../../services/EventBus";
import { SoundSuite } from "../../sound/SoundSuite";
import { CATALOG_ENTRIES, clacks, classicSound, type SoundName } from "../../sound/catalog";
import { BINDING_LABELS } from "../../sound/bindingLabels";
import { bonusTracks, type Song } from "../../../data/songs";
import { appSound } from "../../sound/SoundManager";
import { useSoundSettings } from "../../sound/useSoundSettings";
import { SoundLevels } from "../hud/SoundToggle";
import { LibraryHeader } from "../menu/TeamCard";
import { HudButton, hudButtonClass, hudTabId, HudTabs, PageShell, Panel } from "../componentWarehouse/HudKit";
import type { Mix } from "../../sound/Album";
import { MixControls, TrackList } from "./TrackList";
import "./soundTest.css";

const TABS = ["Match", "Dice", "Menu", "Music"] as const;
type Tab = (typeof TABS)[number];
const DICE = new Set<SoundName>(["diceRoll", "twoDice", "threeDice", "reroll"]);

function group(name: SoundName): Tab {
  if (DICE.has(name)) return "Dice";
  if (name === "select" || name === "invalid") return "Menu";
  return "Match";
}

function SoundRow({ label, details, play }: {
  label: string;
  details?: string[];
  play: () => void;
}) {
  return (
    <Panel className="mn-sound-row">
      {details ? (
        <details>
          <summary>{label}</summary>
          <p>{details.join(", ")}</p>
        </details>
      ) : <strong>{label}</strong>}
      <HudButton
        aria-label={`Play ${label}`}
        onClick={play}
      >
        <span aria-hidden>▶</span> Play
      </HudButton>
    </Panel>
  );
}

function Effects({ tab, suite }: { tab: Tab; suite: SoundSuite }) {
  return (
    <>
      {CATALOG_ENTRIES.filter(({ name }) => group(name) === tab).map((sound) => (
        <SoundRow key={sound.name} label={sound.label} details={BINDING_LABELS[sound.name]}
          play={() => { suite.play(sound.name); }} />
      ))}
      {tab === "Dice" && (
        <>
          <SoundRow label="Coin toss" play={() => { appSound.playSample(classicSound("coin")); }} />
          {clacks.map((url, index) => (
            <SoundRow key={url} label={`Dice clack ${String(index + 1)}`}
              play={() => { appSound.playSample(url); }} />
          ))}
        </>
      )}
      {tab === "Menu" && (
        <SoundRow label="Button tap" play={() => { appSound.playSample(classicSound("tap")); }} />
      )}
    </>
  );
}

export function SoundTest({ eventBus }: { eventBus: EventBus }) {
  const suite = useMemo(() => new SoundSuite(eventBus, appSound), [eventBus]);
  const settings = useSoundSettings();
  const id = useId();
  const [tab, setTab] = useState<Tab>("Match");
  const [song, setSong] = useState<Song>(bonusTracks[0]);
  const [mix, setMix] = useState<Mix | null>(null);
  function listen(selected: Song, layer: Mix | null) {
    setSong(selected);
    setMix(layer);
    appSound.setScene(layer ?? "silent", selected);
  }
  useEffect(() => () => { appSound.stop(); }, []);
  return (
    <PageShell className="mn-library mn-sound">
      <LibraryHeader title="Sound test">
        <div className="flex gap-2">
          <HudButton onClick={() => { settings.setMuted(!settings.muted); }}>
            {settings.muted ? "Unmute" : "Mute"}
          </HudButton>
          <HudButton variant="danger" onClick={() => {
            appSound.stop();
            setMix(null);
          }}>Stop all</HudButton>
        </div>
      </LibraryHeader>
      <div className="mn-sound-levels"><SoundLevels settings={settings} /></div>
      <HudTabs<Tab> label="Sounds" idBase={id} tabs={TABS.map((label) => ({ id: label, label }))}
        value={tab} onChange={setTab} />
      <div id={id + "-panel"} role="tabpanel" aria-labelledby={hudTabId(id, tab)}>
        {tab === "Music" ? (
          <div className="mn-sound-music">
            <MixControls mix={mix} choose={(layer) => { listen(song, layer); }} />
            <TrackList song={song} action={mix ? "Stop" : "Play"} onPick={(selected) => {
              listen(selected, selected === song && mix ? null : mix ?? "menu");
            }} />
          </div>
        ) : <div className="mn-sounds"><Effects tab={tab} suite={suite} /></div>}
      </div>
      <Link to="/" className={hudButtonClass("ghost")}>Back to play</Link>
    </PageShell>
  );
}

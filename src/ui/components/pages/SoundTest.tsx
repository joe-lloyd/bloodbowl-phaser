import { useEffect, useId, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import type { EventBus } from "../../../services/EventBus";
import { SoundSuite } from "../../sound/SoundSuite";
import { CATALOG_ENTRIES, clacks, classicSound, type SoundName } from "../../sound/catalog";
import { BINDING_LABELS } from "../../sound/bindingLabels";
import { songs, type Song } from "../../sound/playlist";
import { appSound } from "../../sound/SoundManager";
import { useSoundSettings } from "../../sound/useSoundSettings";
import { SoundLevels } from "../hud/SoundToggle";
import { LibraryHeader } from "../menu/TeamCard";
import { HudButton, hudButtonClass, hudTabId, HudTabs, PageShell, Panel } from "../componentWarehouse/HudKit";
import "./soundTest.css";

const TABS = ["Match", "Dice", "Menu", "Music"] as const;
type Tab = (typeof TABS)[number];
const TRACKS = [
  ["menu", "Menu"],
  ["drive", "Drive"],
  ["pressure", "Final turns"],
] as const;
type Track = (typeof TRACKS)[number][0];

const DICE = new Set<SoundName>(["diceRoll", "twoDice", "threeDice", "reroll"]);

function group(name: SoundName): Tab {
  if (DICE.has(name)) return "Dice";
  if (name === "select" || name === "invalid") return "Menu";
  return "Match";
}

function SoundRow({ label, details, active, play }: {
  label: string;
  details?: string[];
  active?: boolean;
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
        aria-pressed={active}
        onClick={play}
      >
        <span aria-hidden>▶</span> {active ? "Playing" : "Play"}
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
  const [song, setSong] = useState<Song>(songs[0]);
  const [track, setTrack] = useState<Track | null>(null);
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
            setTrack(null);
          }}>Stop all</HudButton>
        </div>
      </LibraryHeader>
      <div className="mn-sound-levels"><SoundLevels settings={settings} /></div>
      <HudTabs<Tab> label="Sounds" idBase={id} tabs={TABS.map((label) => ({ id: label, label }))}
        value={tab} onChange={setTab} />
      {tab === "Music" && (
        <select className="hud-field mb-3" aria-label="Song" value={song.title} onChange={(event) => {
          const selected = songs.find((item) => item.title === event.target.value);
          if (!selected) return;
          setSong(selected);
          if (track) appSound.setScene(track, selected);
        }}>
          {songs.map(({ title }) => <option key={title}>{title}</option>)}
        </select>
      )}
      <div className="mn-sounds" id={id + "-panel"} role="tabpanel" aria-labelledby={hudTabId(id, tab)}>
        {tab === "Music" ? TRACKS.map(([name, label]) => (
          <SoundRow key={name} label={label} active={name === track} play={() => {
            appSound.setScene(name, song);
            setTrack(name);
          }} />
        )) : <Effects tab={tab} suite={suite} />}
      </div>
      <Link to="/" className={hudButtonClass("ghost")}>Back to play</Link>
    </PageShell>
  );
}

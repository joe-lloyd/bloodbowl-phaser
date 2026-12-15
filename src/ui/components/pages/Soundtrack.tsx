import { useCallback, useEffect, useMemo, useReducer, useState } from "react";
import { Link } from "react-router-dom";
import type { Song } from "../../../data/songs";
import { clock, trackFor } from "../../../data/soundtrack";
import { isAdminUser } from "../../../firebase/admin";
import { useAuth } from "../../hooks/useAuth";
import { Album } from "../../sound/Album";
import { CATALOG, type SoundName } from "../../sound/catalog";
import { HudButton, hudButtonClass, PageShell } from "../componentWarehouse/HudKit";
import { LibraryHeader } from "../menu/TeamCard";
import { ActionIcon, MixControls, TrackList } from "./TrackList";

const cues: SoundName[] = [
  "kickoff", "blockImpact", "knockdown", "pushback", "koInjury", "sendOff",
  "pass", "interception", "turnoverWhistle", "touchdown", "endOfHalf", "fullTime",
];
const labels = { paused: "Play", playing: "Pause", loading: "Cancel", error: "Retry" } as const;
interface Props { album: Album }

function Cover() {
  return (
    <div className="ost-art" aria-hidden="true">
      <svg viewBox="0 0 160 160" fill="currentColor">
        <circle cx="80" cy="80" r="61" fill="none" stroke="currentColor" strokeDasharray="1 3" strokeWidth="8" />
        <path d="M3 47l57 11v43L21 80l28 3-37-19 33 4zM157 47l-57 11v43l39-21-28 3 37-19-33 4z" />
        <path d="M38 40l42-14 42 14-7 54-35 40-35-40z" fill="#091622" stroke="currentColor" strokeWidth="4" />
        <path d="M54 50h53l-6 15-27 46-11-12 11-19H61l6-9h13l6-10H52z" />
      </svg>
    </div>
  );
}

function Timeline({ album }: Props) {
  const { waveform, duration } = trackFor(album.song);
  const position = album.position;
  const bars = useMemo(() => Array.from(waveform, (char, i) => {
    const height = Number.parseInt(char, 36);
    return "M" + String(4 * i + 2) + " " + String(36 - height) + "v" + String(height * 2);
  }).join(""), [waveform]);
  return (
    <div className="ost-timeline">
      <div className="ost-wave">
        <svg viewBox="0 0 576 72" preserveAspectRatio="none" aria-hidden="true">
          <defs>
            <linearGradient id="ost-played">
              <stop offset={position / duration} stopColor="currentColor" />
              <stop offset={position / duration} stopColor="#648392" />
            </linearGradient>
          </defs>
          <path d={bars} stroke="url(#ost-played)" strokeWidth="2.8" />
        </svg>
        <input aria-label="Seek" aria-valuetext={clock(position)} type="range"
          min="0" max={duration} step="0.05" value={position} disabled={album.state === "loading"}
          onChange={(e) => { album.seek(e.target.valueAsNumber); }} />
      </div>
      <div className="ost-clock">
        <time>{clock(position)}</time>
        <time>{clock(duration)}</time>
      </div>
    </div>
  );
}

function Transport({ album }: Props) {
  return (
    <div className="ost-controls">
      <button aria-label="Previous track" onClick={() => { album.skip(-1); }}>
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 4h3v16H4zm16 0L8 12l12 8z" /></svg>
      </button>
      <HudButton variant="primary" aria-label={labels[album.state]} onClick={() => { album.toggle(); }}>
        <ActionIcon action={labels[album.state]} />
      </HudButton>
      <button aria-label="Next track" onClick={() => { album.skip(1); }}>
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M17 4h3v16h-3zM4 4l12 8-12 8z" /></svg>
      </button>
      <button aria-label="Repeat track" aria-pressed={album.repeat} onClick={() => { album.toggleRepeat(); }}>
        <svg className="mn-icon" viewBox="0 0 24 24" aria-hidden="true">
          <path d="m15 2 4 4-4 4M19 6H7q-4 0-4 4v3m6 9-4-4 4-4m-4 4h12q4 0 4-4v-3" />
        </svg>
      </button>
      <label>
        <svg className="mn-icon" viewBox="0 0 24 24" aria-hidden="true">
          <path d="M3 9h4l5-4v14l-5-4H3zm13 0q3 3 0 6m3-9q6 6 0 12" />
        </svg>
        <input aria-label="Listening volume" type="range" min="0" max="1" step="0.01"
          value={album.volume} onChange={(e) => { album.setVolume(e.target.valueAsNumber); }} />
      </label>
    </div>
  );
}

function Player({ album }: Props) {
  const { song } = album;
  return (
    <section className="ost-player" data-song={song.folder} aria-label="Player">
      <div className="ost-title">
        <Cover />
        <div>
          <h2>{song.title}</h2>
          <p className="ost-place">{song.place}</p>
        </div>
      </div>
      <Timeline album={album} />
      <Transport album={album} />
      {album.state === "error" && <p role="alert">This track couldn’t load. Retry or choose another song.</p>}
      <MixControls mix={album.mix} choose={(mix) => { album.setMix(mix); }} />
    </section>
  );
}

function MusicalPlays({ album }: Props) {
  return (
    <section className="ost-cues">
      <h2>Musical plays</h2>
      {album.cueStatus === "error" && <p role="alert">Match cues couldn’t load. Switch tracks and come back to retry.</p>}
      <div>
        {cues.map((name) => (
          <HudButton key={name} disabled={album.cueStatus !== "ready"} aria-pressed={album.activeCue === name}
            onClick={() => { album.playCue(name); }}>
            {name === "pass" ? "Long pass" : CATALOG[name].label}
          </HudButton>
        ))}
      </div>
    </section>
  );
}

export function Soundtrack() {
  const { user } = useAuth();
  const [, refresh] = useReducer((tick: number) => tick + 1, 0);
  const [album] = useState(() => new Album(refresh));
  useEffect(() => () => { album.dispose(); }, [album]);
  const pick = useCallback((song: Song) => {
    if (song === album.song) album.toggle();
    else album.select(song);
  }, [album]);
  const playing = album.state === "playing";
  useEffect(() => {
    if (!playing) return;
    const interval = setInterval(refresh, 100);
    return () => { clearInterval(interval); };
  }, [playing]);
  return (
    <PageShell className="mn-library ost">
      <LibraryHeader title="Soundtrack">
        {isAdminUser(user) && <Link to="/sound-test" className={hudButtonClass("ghost", "sm")}>Sound test</Link>}
      </LibraryHeader>
      <div className="ost-deck">
        <Player album={album} />
        <TrackList song={album.song} action={labels[album.state]} onPick={pick} />
        <MusicalPlays album={album} />
      </div>
    </PageShell>
  );
}

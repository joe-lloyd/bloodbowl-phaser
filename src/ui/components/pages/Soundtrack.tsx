import { useEffect, useReducer, useState } from "react";
import { Link } from "react-router-dom";
import { songs, type Song } from "../../../data/songs";
import { trackFor } from "../../../data/soundtrack";
import { isAdminUser } from "../../../firebase/admin";
import { useAuth } from "../../hooks/useAuth";
import { Album, type Mix } from "../../sound/Album";
import { CATALOG, type SoundName } from "../../sound/catalog";
import { HudButton, hudButtonClass, PageShell } from "../componentWarehouse/HudKit";
import { LibraryHeader } from "../menu/TeamCard";
import "./soundtrack.css";

const cues: SoundName[] = [
  "kickoff", "blockImpact", "knockdown", "pushback", "koInjury", "sendOff",
  "pass", "interception", "turnoverWhistle", "touchdown", "endOfHalf", "fullTime",
];
const mixes: [Mix, string][] = [["menu", "Menu"], ["drive", "Drive"], ["pressure", "Final turns"]];
const cueText = {
  idle: "Play a track to try its match cues.",
  ready: "Pick a play to hear it take over on the next beat.",
  loading: "Loading match cues…",
  error: "Match cues couldn’t load. Switch tracks and come back to retry.",
};
const labels = { paused: "Play", playing: "Pause", loading: "Cancel", error: "Retry" };
interface Props { album: Album }

function clock(t: number) {
  return String(Math.floor(t / 60)) + ":" + String(Math.floor(t % 60)).padStart(2, "0");
}

function Cover({ song }: { song: Song }) {
  return (
    <div className="ost-art" data-song={song.folder} aria-hidden="true">
      <svg viewBox="0 0 160 160" fill="currentColor">
        <circle cx="80" cy="80" r="61" fill="none" stroke="currentColor" strokeDasharray="1 3" strokeWidth="8" />
        <path d="M3 47l57 11v43L21 80l28 3-37-19 33 4zM157 47l-57 11v43l39-21-28 3 37-19-33 4z" />
        <path d="M38 40l42-14 42 14-7 54-35 40-35-40z" fill="#091622" stroke="currentColor" strokeWidth="4" />
        <path d="M54 50h53l-6 15-27 46-11-12 11-19H61l6-9h13l6-10H52z" />
      </svg>
    </div>
  );
}

function TrackList({ album }: Props) {
  return (
    <div className="ost-list" role="group" aria-label="Tracks">
      {songs.map((song) => {
        const selected = song === album.song;
        const playing = selected && album.state === "playing";
        const track = trackFor(song);
        return (
          <button key={song.folder} aria-current={selected ? "true" : undefined}
            aria-label={(playing ? "Pause " : "Play ") + song.title}
            onClick={() => { if (selected) album.toggle(); else album.select(song); }}>
            <Cover song={song} />
            <span><strong>{song.title}</strong><small>{track.lead} · {song.bpm} BPM</small></span>
            <time>{clock(track.duration)}</time>
            <span aria-hidden="true">{playing ? "Ⅱ" : "▶"}</span>
          </button>
        );
      })}
    </div>
  );
}

function Timeline({ album }: Props) {
  const { waveform, duration, sections, sectionTime } = trackFor(album.song);
  const position = album.position;
  const section = Math.min(Math.floor(position / sectionTime), sections.length - 1);
  const bars = Array.from(waveform, (char, i) => {
    const height = Number.parseInt(char, 36);
    return "M" + String(4 * i + 2) + " " + String(36 - height) + "v" + String(height * 2);
  }).join("");
  return (
    <>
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
        <select value={section} aria-label="Jump to section" disabled={album.state === "loading"}
          onChange={(e) => { album.seek(Number(e.target.value) * sectionTime); }}>
          {sections.map((name, i) => (
            <option key={i} value={i}>{clock(i * sectionTime)} · {name}</option>
          ))}
        </select>
        <time>{clock(duration)}</time>
      </div>
    </>
  );
}

function Transport({ album }: Props) {
  return (
    <div className="ost-controls">
      <button aria-label="Previous track" onClick={() => { album.skip(-1); }}>
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 4h3v16H4zm16 0L8 12l12 8z" /></svg>
      </button>
      <HudButton variant="primary" onClick={() => { album.toggle(); }}>
        {labels[album.state]}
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
        <Cover song={song} />
        <div>
          <small>{album.state === "loading" ? "Loading…" : trackFor(song).lead + " · " + String(song.bpm) + " BPM"}</small>
          <h2>{song.title}</h2>
        </div>
      </div>
      <p className="ost-notes">{trackFor(song).note}</p>
      <Timeline album={album} />
      <Transport album={album} />
      {album.state === "error" && <p role="alert">This track couldn’t load. Retry or choose another song.</p>}
      <div className="ost-mix" role="group" aria-label="Match mix">
        {mixes.map(([key, title]) => (
          <button key={key} aria-pressed={album.mix === key} onClick={() => { album.setMix(key); }}>
            {title}
          </button>
        ))}
      </div>
    </section>
  );
}

function MusicalPlays({ album }: Props) {
  return (
    <section className="ost-cues">
      <h2>Musical plays</h2>
      <p>{cueText[album.cueStatus]}</p>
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
        <TrackList album={album} />
      </div>
      <MusicalPlays album={album} />
    </PageShell>
  );
}

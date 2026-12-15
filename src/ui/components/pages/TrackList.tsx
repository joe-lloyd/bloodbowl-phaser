import { memo } from "react";
import { bonusTracks, pitchThemes, songLabel, type Song } from "../../../data/songs";
import { clock, trackFor } from "../../../data/soundtrack";
import type { Mix } from "../../sound/Album";
import "./soundtrack.css";

const mixes: [Mix, string][] = [["menu", "Menu"], ["drive", "Drive"], ["pressure", "Final turns"]];
const groups = [
  { title: "Bonus tracks", tracks: bonusTracks },
  { title: "Pitch themes", tracks: pitchThemes },
];

const symbols = {
  Play: "M6 3.5v17l14-8.5z",
  Pause: "M5 4h5v16H5zm9 0h5v16h-5z",
  Cancel: "M5 5h14v14H5z",
  Stop: "M5 5h14v14H5z",
  Retry: "M4 3v8h8L8.7 7.7a5.6 5.6 0 1 1-2 6.3H3.5a8.8 8.8 0 1 0 3-8.5z",
};

type Action = keyof typeof symbols;

export function ActionIcon({ action }: { action: Action }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d={symbols[action]} />
    </svg>
  );
}

interface TrackProps {
  song: Song;
  action: Action;
  onPick: (song: Song) => void;
}

export const TrackList = memo(function TrackList({ song, action, onPick }: TrackProps) {
  return (
    <div className="ost-list" role="group" aria-label="Tracks">
      {groups.map(({ title, tracks }) => (
        <section key={title} aria-label={title}>
          <h2>{title}</h2>
          {tracks.map((track) => {
            const selected = track === song;
            const label = selected ? action : "Play";
            return (
              <button key={track.folder} data-song={track.folder} aria-current={selected ? "true" : undefined}
                aria-label={label + " " + songLabel(track)} onClick={() => { onPick(track); }}>
                <ActionIcon action={label} />
                <span><strong>{track.title}</strong><small>{track.place}</small></span>
                <time>{clock(trackFor(track).duration)}</time>
              </button>
            );
          })}
        </section>
      ))}
    </div>
  );
});

export function MixControls({ mix, choose }: { mix: Mix | null; choose: (mix: Mix) => void }) {
  return (
    <div className="ost-mix" role="group" aria-label="Match mix">
      {mixes.map(([key, title]) => (
        <button key={key} aria-pressed={mix === key} onClick={() => { choose(key); }}>
          {title}
        </button>
      ))}
    </div>
  );
}

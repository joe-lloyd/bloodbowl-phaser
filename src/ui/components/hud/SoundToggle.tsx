import React from "react";
import { useLocation } from "react-router-dom";
import { songFor, songLabel, songs, type Song } from "../../../data/songs";
import { useSoundSettings } from "../../sound/useSoundSettings";
import { Field } from "../componentWarehouse/HudKit";

function SongPicker({ value, onChange }: {
  value: Song["folder"];
  onChange: (song: Song) => void;
}) {
  return (
    <select
      className="hud-field"
      aria-label="Song"
      value={value}
      onChange={(event) => { onChange(songFor(event.target.value)); }}
    >
      {songs.map((song) => (
        <option key={song.folder} value={song.folder}>{songLabel(song)}</option>
      ))}
    </select>
  );
}

export const SoundToggle: React.FC<{ showTrack?: boolean; voices?: boolean }> = ({ showTrack = true, voices = false }) => {
  const settings = useSoundSettings();

  return (
    <div className="flex flex-col gap-2 pointer-events-auto">
      <label className="flex items-center gap-2 font-hud-body text-hud-sm text-hud-bone">
        <input
          className="hud-check"
          type="checkbox"
          checked={settings.muted}
          onChange={(e) => {
            settings.setMuted(e.target.checked);
          }}
        />
        Mute sound
      </label>
      <SoundLevels settings={settings} voices={voices} />
      <label className="flex items-center gap-2 font-hud-body text-hud-sm text-hud-bone">
        <input
          className="hud-check"
          type="checkbox"
          checked={settings.musicalPlays}
          onChange={(e) => { settings.setMusicalPlays(e.target.checked); }}
        />
        Musical plays
      </label>
      {showTrack && (
        <Field label="Song">
          <SongPicker
            value={settings.song}
            onChange={(song) => { settings.setSong(song.folder); }}
          />
        </Field>
      )}
    </div>
  );
};

export function SoundLevels({ settings, voices }: { settings: ReturnType<typeof useSoundSettings>; voices?: boolean }) {
  const channels = ["volume", "music", "effects"] as const;
  return (
    <>
      {(voices ? [...channels, "voices"] as const : channels).map((channel) => {
        const name = { volume: "Master", music: "Music", effects: "Effects", voices: "Voices" }[
          channel
        ];
        return (
          <Field
            key={channel}
            label={`${name} ${String(Math.round(settings[channel] * 100))} / 100`}
          >
            <input
              aria-label={name}
              className="w-full accent-hud-gold"
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={settings[channel]}
              onChange={(e) => {
                settings.setVolume(channel, e.target.valueAsNumber);
              }}
            />
          </Field>
        );
      })}
    </>
  );
}

export function SoundMenu() {
  const { muted, volume } = useSoundSettings();
  const { pathname } = useLocation();
  return (
    <>
      <button
        type="button"
        aria-label="Sound settings"
        popoverTarget="menu-mixer"
        className="grid size-10 place-items-center text-hud-bone hover:text-hud-gold"
      >
        <svg className="mn-icon" viewBox="0 0 24 24" aria-hidden="true">
          <path d="M3 9h4l5-4v14l-5-4H3z" />
          {muted || !volume ? (
            <path d="m16 10 5 5m0-5-5 5" />
          ) : (
            <path d="M16 9q3 3 0 6m3-9q6 6 0 12" />
          )}
        </svg>
      </button>
      <div
        id="menu-mixer"
        popover="auto"
        className="fixed inset-auto right-3 top-14 m-0 w-60 rounded-hud border border-hud-edge bg-[#14171d] p-4 shadow-xl"
      >
        <SoundToggle showTrack={pathname !== "/sound-test"} />
      </div>
    </>
  );
}

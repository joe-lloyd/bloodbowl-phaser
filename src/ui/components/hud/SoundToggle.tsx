import React, { useRef } from "react";
import { Link, useLocation } from "react-router-dom";
import { songFor, songLabel, songs, type Song } from "../../../data/songs";
import { useSoundSettings } from "../../sound/useSoundSettings";
import { GameUpdates } from "../common/GameUpdates";
import { Field, hudButtonClass } from "../componentWarehouse/HudKit";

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

export const SoundToggle: React.FC<{ showTrack?: boolean }> = ({ showTrack = true }) => {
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
      <SoundLevels settings={settings} />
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

export function SoundLevels({ settings }: { settings: ReturnType<typeof useSoundSettings> }) {
  const channels = ["volume", "music", "effects"] as const;
  return (
    <>
      {channels.map((channel) => {
        const name = { volume: "Master", music: "Music", effects: "Effects" }[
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

function hide(panel: HTMLElement | null): void {
  if (panel && "hidePopover" in panel) panel.hidePopover();
}

export function SettingsMenu() {
  const { pathname } = useLocation();
  const panel = useRef<HTMLDivElement>(null);
  return (
    <>
      <button
        type="button"
        aria-label="Settings" title="Settings"
        popoverTarget="menu-mixer"
        className="grid size-10 place-items-center text-hud-bone hover:text-hud-gold"
      >
        <svg className="mn-icon" viewBox="0 0 24 24" aria-hidden="true">
          <circle cx="12" cy="12" r="3" />
          <path d="M10 2h4l.6 2.6 2.4 1.4 2.6-.7 2 3.4-2 2v2.6l2 2-2 3.4L17 18l-2.4 1.4L14 22h-4l-.6-2.6L7 18l-2.6.7-2-3.4 2-2v-2.6l-2-2 2-3.4L7 6l2.4-1.4Z" />
        </svg>
      </button>
      <div
        ref={panel}
        id="menu-mixer"
        popover="auto"
        className="fixed inset-auto right-3 top-14 m-0 max-h-[calc(100dvh-5rem)] w-72 max-w-[94vw] overflow-y-auto rounded-hud border border-hud-edge bg-[#14171d] p-4 shadow-xl"
      >
        <GameUpdates />
        <h2 className="mt-4 mb-2 font-bold text-hud-gold">Sound</h2>
        <SoundToggle showTrack={pathname !== "/sound-test"} />
        <Link
          to="/music"
          className={`${hudButtonClass("ghost", "sm")} mt-4 w-full`}
          onClick={() => {
            hide(panel.current);
          }}
        >
          Soundtrack
        </Link>
      </div>
    </>
  );
}

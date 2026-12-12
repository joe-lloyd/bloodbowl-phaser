import React from "react";
import { useSoundSettings } from "../../sound/useSoundSettings";
import { Field } from "../componentWarehouse/HudKit";

export const SoundToggle: React.FC = () => {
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
    </div>
  );
};

export function SoundLevels({ settings }: { settings: ReturnType<typeof useSoundSettings> }) {
  return (
    <>
      {(["volume", "music", "effects"] as const).map((channel) => {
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

export function SoundMenu() {
  const { muted, volume } = useSoundSettings();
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
        <SoundToggle />
      </div>
    </>
  );
}

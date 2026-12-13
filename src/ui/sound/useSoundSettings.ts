import { useEffect, useState } from "react";
import { soundSettings, type SoundSettings } from "./settings";

export function useSoundSettings(): SoundSettings & {
  setMusicalPlays: typeof soundSettings.setMusicalPlays;
  setSong: typeof soundSettings.setSong;
  setMuted: (muted: boolean) => void;
  setVolume: typeof soundSettings.setVolume;
} {
  const [settings, setSettings] = useState(soundSettings.get());

  useEffect(() => soundSettings.subscribe(setSettings), []);

  return {
    ...settings,
    setMuted: (muted: boolean) => {
      soundSettings.setMuted(muted);
    },
    setMusicalPlays: soundSettings.setMusicalPlays.bind(soundSettings),
    setSong: soundSettings.setSong.bind(soundSettings),
    setVolume: soundSettings.setVolume.bind(soundSettings),
  };
}

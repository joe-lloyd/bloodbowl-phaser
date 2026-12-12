import { useEffect, useState } from "react";
import { soundSettings, type SoundSettings } from "./settings";

export function useSoundSettings(): SoundSettings & {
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
    setVolume: soundSettings.setVolume.bind(soundSettings),
  };
}

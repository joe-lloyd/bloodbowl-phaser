import {
  parseSoundSettings,
  type SoundSettings,
} from "../../boundary/soundSettings";
import { songs } from "../../data/songs";

export type { SoundSettings } from "../../boundary/soundSettings";

const STORAGE_KEY = "bb-sound-settings";

const DEFAULT_SETTINGS: SoundSettings = {
  song: songs[0].folder,
  muted: false,
  musicalPlays: true,
  volume: 0.7,
  effects: 1,
  music: 0.35,
  voices: 1,
};

const MASTER_LEVEL = 0.4;

export function outputGain(settings: SoundSettings): number {
  return settings.muted ? 0 : settings.volume * MASTER_LEVEL;
}

function readSettings(): SoundSettings {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULT_SETTINGS };
    return parseSoundSettings(raw);
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

function writeSettings(settings: SoundSettings): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
  } catch {
    return;
  }
}

type Listener = (settings: SoundSettings) => void;

class SoundSettingsStore {
  private settings: SoundSettings = readSettings();
  private listeners = new Set<Listener>();

  get(): SoundSettings {
    return this.settings;
  }

  private save(changes: Partial<SoundSettings>): void {
    this.settings = { ...this.settings, ...changes };
    writeSettings(this.settings);
    for (const listener of this.listeners) listener(this.settings);
  }

  setMuted(muted: boolean): void {
    this.save({ muted });
  }

  setMusicalPlays(musicalPlays: boolean): void {
    this.save({ musicalPlays });
  }

  setSong(song: SoundSettings["song"]): void {
    this.save({ song });
  }

  setVolume(channel: "volume" | "effects" | "music" | "voices", volume: number): void {
    this.save({ [channel]: Math.min(1, Math.max(0, volume)) });
  }

  subscribe(listener: Listener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }
}

export const soundSettings = new SoundSettingsStore();

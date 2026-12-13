import { Score } from "./Score";
import type { Song } from "./playlist";
import type { Scene } from "./SongPlayer";
import { type PlaybackUnit, sample } from "./synth";
import { classicSound, SAMPLE_URLS, type SoundCatalogEntry } from "./catalog";
import { outputGain, soundSettings } from "./settings";
import { loadAudio } from "../../boundary/audio";

type Build = (ctx: AudioContext, dest: AudioNode) => PlaybackUnit;

export class SoundManager {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private effects: GainNode | null = null;
  private score: Score | null = null;
  private title = "";
  private readonly listeners = new Set<() => void>();

  readonly nowPlaying = {
    current: () => this.title,
    subscribe: (listener: () => void) => {
      this.listeners.add(listener);
      return () => this.listeners.delete(listener);
    },
  };

  private preview: Song | undefined;
  private scene: Scene = "silent";
  private activeUnits = new Set<PlaybackUnit>();

  private samples = new Map<string, Promise<AudioBuffer | null>>();

  private generation = 0;
  private unsubscribeSettings: (() => void) | null = null;

  public unlock() {
    if (!this.ctx) {
      try {
        this.init();
      } catch {
        return;
      }
    }
    if (this.ctx?.state !== "running" && !document.hidden) {
      void this.ctx?.resume().catch(() => undefined);
    }
  }

  private init() {
    const ctx = defaultCreateContext();
    this.ctx = ctx;
    this.masterGain = ctx.createGain();
    this.masterGain.gain.value = outputGain(soundSettings.get());
    this.masterGain.connect(ctx.destination);
    this.effects = ctx.createGain();
    this.effects.gain.value = soundSettings.get().effects;
    this.effects.connect(this.masterGain);
    this.score = new Score(ctx, this.masterGain, (title) => {
      this.title = title;
      for (const listener of this.listeners) listener();
    });
    this.mix();
    this.unsubscribeSettings = soundSettings.subscribe(() => {
      this.mix();
    });
    document.addEventListener("visibilitychange", this.visibility);
    for (const url of SAMPLE_URLS) this.samples.set(url, loadSample(ctx, url));
  }

  private readonly visibility = () => {
    if (document.hidden) {
      void this.ctx?.suspend().catch(() => undefined);
    } else {
      this.unlock();
    }
  };

  private mix() {
    if (!this.ctx || !this.effects || !this.masterGain) return;
    const settings = soundSettings.get();
    const now = this.ctx.currentTime;
    this.masterGain.gain.setTargetAtTime(outputGain(settings), now, 0.01);
    this.effects.gain.setTargetAtTime(settings.effects, now, 0.01);
    this.score?.update(this.scene, settings, this.preview);
  }

  public setScene(scene: Scene, preview?: Song) {
    this.preview = preview;
    this.scene = scene;
    this.score?.update(scene, soundSettings.get(), preview);
  }

  public nextTrack() {
    this.score?.next();
  }

  public playCue(entry: SoundCatalogEntry) {
    const settings = soundSettings.get();
    if (!settings.musicalPlays || !settings.effects || !this.effects || document.hidden) return false;
    return this.score?.playCue(entry, this.effects) ?? false;
  }

  public accent(seconds: number) {
    if (soundSettings.get().effects) this.score?.accent(seconds);
  }

  private play(build: Build, durationMs: number): void {
    if (!this.ctx || !this.effects || document.hidden) return;
    try {
      if (this.ctx.state === "suspended") {
        void this.ctx.resume().catch(() => undefined);
      }
      const unit = build(this.ctx, this.effects);
      this.activeUnits.add(unit);
      setTimeout(
        () => this.activeUnits.delete(unit),
        Math.max(durationMs, 0) + 250
      );
    } catch (error) {
      console.error("SoundManager: Error playing sound", error);
    }
  }

  public playSample(
    url: string,
    {
      fallback,
      level = 1,
      pan = 0,
      rate = 1,
    }: {
      fallback?: SoundCatalogEntry;
      level?: number;
      pan?: number;
      rate?: number;
    } = {}
  ): void {
    if (!this.ctx || document.hidden || soundSettings.get().muted) return;
    const loading = this.samples.get(url) ?? loadSample(this.ctx, url);
    this.samples.set(url, loading);
    const generation = this.generation;
    void loading.then((buffer) => {
      if (generation !== this.generation) return;
      if (!buffer) {
        if (fallback) this.play(fallback.build, fallback.durationMs);
        return;
      }
      this.play(
        (ctx, dest) => sample(ctx, dest, { buffer, level, pan, rate }),
        (buffer.duration / rate) * 1000
      );
    });
  }

  public stop(): void {
    this.setScene("silent");
    this.generation += 1;
    this.activeUnits.forEach((unit) => {
      try {
        unit.stop();
      } catch (error) {
        console.error("SoundManager: Error stopping unit", error);
      }
    });
    this.activeUnits.clear();
  }

  public dispose(): void {
    this.stop();
    this.unsubscribeSettings?.();
    this.unsubscribeSettings = null;
    document.removeEventListener("visibilitychange", this.visibility);
    if (this.ctx && this.ctx.state !== "closed") {
      this.ctx.close().catch((error: unknown) => {
        console.error("SoundManager: Error closing AudioContext", error);
      });
    }
    this.score = null;
    this.effects = null;
    this.ctx = null;
    this.masterGain = null;
    this.samples.clear();
  }
}

async function loadSample(
  ctx: AudioContext,
  url: string
): Promise<AudioBuffer | null> {
  try {
    return await loadAudio(ctx, url);
  } catch (error) {
    console.warn(`SoundManager: could not load ${url}, using synth`, error);
    return null;
  }
}

function defaultCreateContext(): AudioContext {
  const browser: {
    AudioContext?: typeof AudioContext;
    webkitAudioContext?: typeof AudioContext;
  } = globalThis;
  const Ctor = browser.AudioContext ?? browser.webkitAudioContext;
  if (!Ctor) {
    throw new Error("Web Audio API is not available in this browser");
  }
  return new Ctor();
}

export const appSound = new SoundManager();

function unlock() {
  appSound.unlock();
}

function button(event: MouseEvent) {
  if (
    !(event.target instanceof Element) ||
    !event.target.closest("button:enabled, a[href]")
  )
    return;
  if (soundSettings.get().muted || location.pathname === "/music") return;
  appSound.playSample(classicSound("tap"));
}

export function mountAudio() {
  document.addEventListener("pointerdown", unlock);
  document.addEventListener("keydown", unlock);
  document.addEventListener("pointerup", unlock);
  document.addEventListener("click", button, { capture: true });
  return () => {
    document.removeEventListener("pointerdown", unlock);
    document.removeEventListener("keydown", unlock);
    document.removeEventListener("pointerup", unlock);
    document.removeEventListener("click", button, { capture: true });
    appSound.dispose();
  };
}

import { songFor, type Song } from "../../data/songs";
import type { SoundCatalogEntry } from "./catalog";
import { SongPlayer, type Scene } from "./SongPlayer";
import type { SoundSettings } from "./settings";

export class Score {
  private readonly volume: GainNode;
  private readonly duck: GainNode;
  private readonly ctx: AudioContext;
  private scene: Scene = "silent";
  private player: SongPlayer | null = null;
  private enabled = false;

  constructor(ctx: AudioContext, master: GainNode) {
    this.ctx = ctx;
    this.volume = ctx.createGain();
    this.duck = ctx.createGain();
    this.duck.connect(this.volume).connect(master);
  }

  update(scene: Scene, settings: SoundSettings, choice: { preview?: Song | undefined; pitch?: Song | undefined }) {
    this.volume.gain.setTargetAtTime(
      settings.music,
      this.ctx.currentTime,
      0.02
    );
    this.enabled =
      scene !== "silent" && scene !== "break" && audible(settings);
    const song = choice.preview ?? choice.pitch ?? songFor(settings.song);
    this.select(song, scene);
    this.syncCues(settings);
    if (!this.player && this.enabled)
      void this.start(song, choice.preview ? "preview" : "game");
  }

  private select(song: Song, scene: Scene) {
    if (scene === "silent" || this.player?.song !== song) {
      this.player?.stop();
      this.player = null;
    }
    if (this.scene !== scene) this.player?.mix(scene);
    this.scene = scene;
  }

  private syncCues(settings: SoundSettings) {
    if (!settings.musicalPlays || !audible(settings) || !settings.effects)
      this.player?.cues?.stop();
  }

  playCue(entry: SoundCatalogEntry, effects: GainNode) {
    return this.enabled && (this.player?.cues?.play(entry, effects) ?? false);
  }

  accent(seconds: number) {
    const now = this.ctx.currentTime;
    this.duck.gain.cancelScheduledValues(now);
    this.duck.gain.setTargetAtTime(0.23, now, 0.024);
    this.duck.gain.setTargetAtTime(1, now + seconds, 0.24);
  }

  private async start(song: Song, mode: "preview" | "game") {
    const player = new SongPlayer(this.ctx, this.duck, { song, mode });
    this.player = player;
    const ready = await player.play(this.scene);
    if (this.player !== player) return;
    if (ready) player.mix(this.scene);
    else this.player = null;
  }
}

function audible(settings: SoundSettings) {
  return !settings.muted && settings.music > 0 && settings.volume > 0;
}

import type { SoundCatalogEntry } from "./catalog";
import { Playlist, songs, type Song } from "./playlist";
import { SongPlayer, type Scene } from "./SongPlayer";
import type { SoundSettings } from "./settings";

export class Score {
  private readonly volume: GainNode;
  private readonly duck: GainNode;
  private readonly ctx: AudioContext;
  private readonly playlist = new Playlist();
  private readonly announce: (title: string) => void;
  private scene: Scene = "silent";
  private preview: Song | undefined;
  private player: SongPlayer | null = null;
  private rest: ReturnType<typeof setTimeout> | undefined;
  private played = 0;
  private enabled = false;

  constructor(
    ctx: AudioContext,
    master: GainNode,
    announce: (title: string) => void
  ) {
    this.ctx = ctx;
    this.announce = announce;
    this.volume = ctx.createGain();
    this.duck = ctx.createGain();
    this.duck.connect(this.volume).connect(master);
  }

  update(scene: Scene, settings: SoundSettings, preview?: Song) {
    this.volume.gain.setTargetAtTime(
      settings.music,
      this.ctx.currentTime,
      0.02
    );
    this.enabled = scene !== "silent" && audible(settings);
    this.syncCues(settings);
    if (preview !== this.preview || scene === "silent") this.clear();
    this.preview = preview;
    if (this.scene !== scene) this.changeScene(scene);
    if (!this.player && !this.rest && this.enabled) void this.start();
  }

  private syncCues(settings: SoundSettings) {
    if (!settings.musicalPlays || !this.enabled || !settings.effects)
      this.player?.cues?.stop();
  }

  playCue(entry: SoundCatalogEntry, effects: GainNode) {
    return this.enabled && (this.player?.cues?.play(entry, effects) ?? false);
  }

  next() {
    if (!this.enabled || this.preview) return;
    this.clear();
    this.played = 0;
    void this.start();
  }

  accent(seconds: number) {
    const now = this.ctx.currentTime;
    this.duck.gain.cancelScheduledValues(now);
    this.duck.gain.setTargetAtTime(0.23, now, 0.024);
    this.duck.gain.setTargetAtTime(1, now + seconds, 0.24);
  }

  private changeScene(scene: Scene) {
    this.scene = scene;
    this.player?.mix(scene);
    if (scene === "drive" || scene === "pressure") this.cancelRest();
  }

  private cancelRest() {
    clearTimeout(this.rest);
    this.rest = undefined;
  }

  private clear() {
    this.cancelRest();
    this.player?.stop();
    this.player = null;
    this.announce("");
  }

  private async start(remaining: number = songs.length) {
    const song = this.preview ?? this.playlist.take();
    const player = new SongPlayer(this.ctx, this.duck, {
      song,
      loop: Boolean(this.preview),
    });
    this.player = player;
    const ready = await player.play(() => {
      this.finish(player);
    });
    if (this.player !== player) return;
    if (ready) {
      player.mix(this.scene);
      this.announce(song.title);
      return;
    }
    this.player = null;
    if (!this.preview && this.enabled && remaining > 1)
      void this.start(remaining - 1);
  }

  private finish(player: SongPlayer) {
    if (this.player !== player) return;
    this.player = null;
    this.announce("");
    this.played++;
    if (!this.enabled) return;
    const pause =
      this.scene === "menu" || (this.scene === "drive" && this.played >= 2);
    if (pause) this.played = 0;
    this.rest = setTimeout(
      () => {
        this.rest = undefined;
        if (this.enabled) void this.start();
      },
      pause ? 24_000 : 450
    );
  }
}

function audible(settings: SoundSettings) {
  return !settings.muted && settings.music > 0 && settings.volume > 0;
}

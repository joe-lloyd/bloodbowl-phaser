import { loadAudio } from "../../boundary/audio";
import { ironDrive } from "./catalog";
import type { SoundSettings } from "./settings";

const mixes = {
  silent: [0, 0, 0],
  menu: [1, 0, 0],
  drive: [0.83, 0.72, 0],
  pressure: [0.76, 0.82, 0.92],
} as const;

export type Scene = keyof typeof mixes;

export class Score {
  private readonly tracks = new Map<number, GainNode>();
  private readonly volume: GainNode;
  private readonly duck: GainNode;
  private readonly ctx: AudioContext;
  private startTime = 0;
  private scene: Scene = "silent";
  private loading = false;

  constructor(ctx: AudioContext, master: GainNode) {
    this.ctx = ctx;
    this.volume = ctx.createGain();
    this.duck = ctx.createGain();
    this.duck.connect(this.volume).connect(master);
  }

  update(scene: Scene, settings: SoundSettings) {
    this.volume.gain.setTargetAtTime(
      settings.music,
      this.ctx.currentTime,
      0.02
    );
    this.scene = scene;
    for (const [index, track] of this.tracks) this.fade(track, index);
    if (
      this.loading ||
      scene === "silent" ||
      settings.muted ||
      !settings.music ||
      !settings.volume
    )
      return;
    this.loading = true;
    void this.start();
  }

  accent(seconds: number) {
    const now = this.ctx.currentTime;
    this.duck.gain.cancelScheduledValues(now);
    this.duck.gain.setTargetAtTime(0.23, now, 0.024);
    this.duck.gain.setTargetAtTime(1, now + seconds, 0.24);
  }

  private fade(track: GainNode, index: number) {
    track.gain.setTargetAtTime(
      mixes[this.scene][index] ?? 0,
      this.ctx.currentTime,
      this.scene === "silent" ? 0.01 : 0.32
    );
  }

  private async start() {
    await this.layer("lanterns-layered", 0);
    if (this.ctx.state === "closed") return;
    await Promise.all([
      this.layer("rush-layered", 1),
      this.layer("overtime-layered", 2),
    ]);
  }

  private async layer(name: string, index: number) {
    const ctx = this.ctx;
    const buffer = await loadAudio(ctx, ironDrive(name)).catch(() => null);
    if (!buffer || ctx.state === "closed") return;
    const track = ctx.createGain();
    track.gain.value = index === 0 ? mixes[this.scene][0] : 0;
    this.tracks.set(index, track);
    this.fade(track, index);
    const loop = ctx.createBufferSource();
    loop.buffer = buffer;
    loop.loop = true;
    loop.connect(track).connect(this.duck);
    const at = ctx.currentTime + 0.04;
    if (this.tracks.size === 1) this.startTime = at;
    loop.start(at, (at - this.startTime) % buffer.duration);
  }
}

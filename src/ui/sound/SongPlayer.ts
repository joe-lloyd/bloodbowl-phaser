import { loadAudio } from "../../boundary/audio";
import { PlayCues } from "./PlayCues";
import type { Layer } from "./playMix";
import { layers, type Song } from "./playlist";

const mixes = {
  silent: [0, 0, 0],
  menu: [1, 0, 0],
  drive: [0.83, 0.72, 0],
  pressure: [0.76, 0.82, 0.92],
} as const;

export type Scene = keyof typeof mixes;

export class SongPlayer {
  private readonly ctx: AudioContext;
  private readonly output: GainNode;
  private readonly parts: Layer[] = [];
  private readonly song: Song;
  private readonly bar: number;
  private readonly loop: boolean;
  private start = 0;
  private stopped = false;
  cues: PlayCues | undefined;

  constructor(
    ctx: AudioContext,
    dest: GainNode,
    options: { song: Song; loop: boolean }
  ) {
    this.ctx = ctx;
    this.output = ctx.createGain();
    this.output.connect(dest);
    this.song = options.song;
    this.bar = 240 / options.song.bpm;
    this.loop = options.loop;
  }

  async play(ended: () => void): Promise<boolean> {
    const buffers = await Promise.all(
      layers(this.song).map((url) => loadAudio(this.ctx, url).catch(() => null))
    );
    const base = buffers[0];
    if (!base || this.stopped || this.ctx.state === "closed") return false;
    this.start = this.ctx.currentTime + 0.04;
    this.cues = new PlayCues(this.ctx, this.output, {
      start: this.start,
      beat: this.bar / 4,
      loop: this.loop,
      layers: this.parts,
      folder: this.song.folder,
    });
    this.startLayers(buffers, ended);
    if (!this.loop) this.fadeOut(this.start + base.duration - 0.16, 0.16);
    return true;
  }

  private startLayers(buffers: (AudioBuffer | null)[], ended: () => void) {
    for (const [index, buffer] of buffers.entries()) {
      if (!buffer) continue;
      const source = this.ctx.createBufferSource();
      const level = this.ctx.createGain();
      level.gain.value = 0;
      source.buffer = buffer;
      source.loop = this.loop;
      if (index === 0 && !this.loop)
        source.addEventListener("ended", ended, { once: true });
      source.connect(level).connect(this.cues?.backing ?? this.output);
      this.parts.push({ source, gain: level.gain, index });
      source.start(this.start);
    }
  }

  mix(scene: Scene) {
    const now = this.ctx.currentTime;
    const at = this.entryTime(scene, now);
    for (const { gain, index } of this.parts) {
      const level = (s: Scene) => {
        const trim = this.song.folder === "iron-drive" ? ironLevel(s) : 1;
        return (mixes[s][index] ?? 0) * trim;
      };
      gain.cancelScheduledValues(now);
      gain.setTargetAtTime(level(scene), at, now < this.start ? 0.016 : 0.24);
      if (scene === "pressure" && !this.loop) {
        gain.setTargetAtTime(level("drive"), at + 8 * this.bar, 0.38);
      }
    }
  }

  private entryTime(scene: Scene, now: number) {
    if (this.loop || scene === "menu" || now <= this.start) return now;
    return this.start + Math.ceil((now - this.start) / this.bar) * this.bar;
  }

  private fadeOut(at: number, duration: number) {
    const gain = this.output.gain;
    gain.cancelScheduledValues(at);
    gain.setValueAtTime(gain.value, at);
    gain.linearRampToValueAtTime(0, at + duration);
  }

  stop() {
    this.stopped = true;
    this.cues?.stop();
    const now = this.ctx.currentTime;
    this.fadeOut(now, 0.05);
    for (const { source } of this.parts) source.stop(now + 0.05);
  }
}

function ironLevel(scene: Scene) {
  return scene === "menu" ? 0.68 : 0.87;
}

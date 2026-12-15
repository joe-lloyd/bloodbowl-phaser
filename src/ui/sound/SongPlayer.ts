import { loadAudio } from "../../boundary/audio";
import { PlayCues } from "./PlayCues";
import type { Layer } from "./playMix";
import type { Song } from "../../data/songs";
import { ironDrive } from "./catalog";

const mixes = {
  silent: [0, 0, 0],
  break: [0, 0, 0],
  menu: [1, 0, 0],
  drive: [0.83, 0.72, 0],
  pressure: [0.76, 0.82, 0.92],
} as const;

export type Scene = keyof typeof mixes;

export class SongPlayer {
  private readonly ctx: AudioContext;
  private readonly output: GainNode;
  private readonly parts: Layer[] = [];
  readonly song: Song;
  private readonly bar: number;
  private readonly mode: "preview" | "game";
  private readonly advance: (() => void) | undefined;
  private start = 0;
  private stopped = false;
  cues: PlayCues | undefined;

  constructor(
    ctx: AudioContext,
    dest: GainNode,
    options: { song: Song; mode: "preview" | "game"; advance?: () => void }
  ) {
    this.ctx = ctx;
    this.output = ctx.createGain();
    this.output.connect(dest);
    this.song = options.song;
    this.bar = 240 / options.song.bpm;
    this.mode = options.mode;
    this.advance = options.advance;
  }

  async play(offset = 0): Promise<boolean> {
    const buffers = await Promise.all(
      layers(this.song).map((url) => loadAudio(this.ctx, url).catch(() => null))
    );
    const base = buffers[0];
    if (!base || this.stopped || this.ctx.state === "closed") return false;
    this.start = this.ctx.currentTime + 0.04 - offset;
    this.cues = new PlayCues(this.ctx, this.output, {
      start: this.start,
      beat: this.bar / 4,
      layers: this.parts,
      folder: "cueFolder" in this.song ? this.song.cueFolder : this.song.folder,
    });
    this.startLayers(buffers, offset);
    return true;
  }

  get position() {
    return Math.max(0, this.ctx.currentTime - this.start);
  }

  seek(offset: number, scene: Scene) {
    const buffers: (AudioBuffer | null)[] = [];
    for (const { source, index } of this.parts) {
      buffers[index] = source.buffer;
      if (this.advance) source.removeEventListener("ended", this.advance);
      source.stop();
    }
    this.parts.length = 0;
    this.start = this.ctx.currentTime - offset;
    this.cues?.reset(this.start);
    this.startLayers(buffers, offset);
    this.mix(scene, "seek");
  }

  private startLayers(buffers: (AudioBuffer | null)[], offset: number) {
    for (const [index, buffer] of buffers.entries()) {
      if (!buffer) continue;
      const source = this.ctx.createBufferSource();
      const level = this.ctx.createGain();
      level.gain.value = 0;
      source.buffer = buffer;
      source.loop = !this.advance;
      if (this.advance && index === 0)
        source.addEventListener("ended", this.advance, { once: true });
      source.connect(level).connect(this.cues?.backing ?? this.output);
      this.parts.push({ source, gain: level.gain, index });
      source.start(this.start + offset, offset);
    }
  }

  mix(scene: Scene, change: "blend" | "seek" = "blend") {
    const now = this.ctx.currentTime;
    const at = this.entryTime(scene, now);
    const quick = change === "seek" || now <= this.start || scene === "break";
    for (const { gain, index } of this.parts) {
      const level = (s: Scene) => {
        const trim = this.song.folder === "iron-drive" ? ironLevel(s) : 1;
        return (mixes[s][index] ?? 0) * trim;
      };
      gain.cancelScheduledValues(now);
      gain.setTargetAtTime(level(scene), at, quick ? 0.016 : 0.24);
      if (scene === "pressure" && this.mode === "game") {
        gain.setTargetAtTime(level("drive"), at + 8 * this.bar, 0.38);
      }
    }
  }

  private entryTime(scene: Scene, now: number) {
    if (scene === "break") return Math.max(now, this.cues?.nextStart ?? 0);
    if (
      this.mode === "preview" ||
      scene === "menu" ||
      now <= this.start
    )
      return now;
    return this.start + Math.ceil((now - this.start) / this.bar) * this.bar;
  }

  stop() {
    this.stopped = true;
    this.cues?.stop();
    const now = this.ctx.currentTime;
    const gain = this.output.gain;
    gain.setValueAtTime(gain.value, now);
    gain.linearRampToValueAtTime(0, now + 0.05);
    for (const { source } of this.parts) {
      if (this.advance) source.removeEventListener("ended", this.advance);
      source.stop(now + 0.05);
    }
  }
}

function ironLevel(scene: Scene) {
  return scene === "menu" ? 0.68 : 0.87;
}

function layers(song: Song) {
  if (song.folder === "iron-drive") {
    return ["lanterns-layered", "rush-layered", "overtime-layered"].map(
      (name) => ironDrive(name)
    );
  }
  return ["menu", "drive", "pressure"].map(
    (part) => `/assets/sounds/${song.folder}/${part}.mp3`
  );
}

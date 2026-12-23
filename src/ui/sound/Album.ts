import { bonusTracks, pitchThemes, type Song } from "../../data/songs";
import { trackFor } from "../../data/soundtrack";
import { CATALOG, type SoundName } from "./catalog";
import { defaultCreateContext } from "./SoundManager";
import { SongPlayer } from "./SongPlayer";

export type Mix = "menu" | "drive" | "pressure";
const songs = [...bonusTracks, ...pitchThemes] as const;

function audio(volume: number) {
  const ctx = defaultCreateContext();
  const master = ctx.createGain();
  master.gain.value = volume * 0.4;
  master.connect(ctx.destination);
  const music = ctx.createGain();
  music.gain.value = 0.35;
  music.connect(master);
  return { ctx, master, music };
}

export class Album {
  private audio: ReturnType<typeof audio> | undefined;
  private player: SongPlayer | undefined;
  private offset = 0;
  private readonly update: () => void;
  song: Song = songs[0];
  state: "paused" | "loading" | "playing" | "error" = "paused";
  mix: Mix = "pressure";
  volume = 0.7;
  repeat = false;
  private cue: SoundName | undefined;

  constructor(update: () => void) {
    this.update = update;
  }

  get position() {
    return this.player?.cues ? this.player.position : this.offset;
  }

  get cueStatus() {
    if (this.state !== "playing") return "idle";
    return this.player?.cues?.status ?? "loading";
  }

  setVolume(volume: number) {
    this.volume = volume;
    const bus = this.audio;
    if (bus) bus.master.gain.setTargetAtTime(volume * 0.4, bus.ctx.currentTime, 0.01);
    this.update();
  }

  setMix(mix: Mix) {
    this.mix = mix;
    this.player?.mix(mix);
    this.update();
  }

  toggleRepeat() {
    this.repeat = !this.repeat;
    this.update();
  }

  select(song: Song) {
    this.reset();
    this.song = song;
    void this.start();
  }

  skip(direction: -1 | 1) {
    const next = (songs.indexOf(this.song) + direction + songs.length) % songs.length;
    this.select(songs[next] ?? songs[0]);
  }

  toggle() {
    if (this.state === "loading") this.reset();
    else if (this.state === "playing") {
      this.state = "paused";
      void this.audio?.ctx.suspend();
    } else void this.start();
    this.update();
  }

  private async start() {
    this.state = "loading";
    this.update();
    let player = this.player;
    try {
      const { ctx, music } = (this.audio ??= audio(this.volume));
      const resume = ctx.resume();
      player ??= new SongPlayer(ctx, music, { song: this.song, mode: "preview", advance: this.advance });
      this.player = player;
      const [ready] = await Promise.all([player.cues ? true : player.play(this.mix, this.offset), resume]);
      if (this.player !== player) return;
      if (!ready) throw new Error("Track unavailable");
      this.state = "playing";
      player.mix(this.mix);
    } catch {
      if (this.player !== player) return;
      this.reset();
      this.state = "error";
    }
    this.update();
  }

  private readonly advance = () => {
    if (this.repeat) this.seek(0);
    else if (this.song === songs.at(-1)) {
      this.reset();
      this.song = songs[0];
      this.update();
    } else this.skip(1);
  };

  seek(seconds: number) {
    this.offset = Math.min(seconds, trackFor(this.song).duration - 0.01);
    this.cue = undefined;
    if (this.player?.cues) {
      this.player.seek(this.offset, this.mix);
    }
    this.update();
  }

  playCue(name: SoundName) {
    const cues = this.player?.cues;
    if (!cues || !this.audio) return;
    cues.stop();
    if (cues.play(CATALOG[name], this.audio.master)) this.cue = name;
    this.update();
  }

  get activeCue() {
    return this.player?.cues?.playing ? this.cue : undefined;
  }

  private reset() {
    this.player?.stop();
    this.player = undefined;
    this.offset = 0;
    this.state = "paused";
    this.cue = undefined;
  }

  dispose() {
    this.reset();
    void this.audio?.ctx.close();
    this.audio = undefined;
  }
}

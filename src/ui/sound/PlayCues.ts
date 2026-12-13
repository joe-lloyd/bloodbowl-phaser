import {
  loadPlayScore,
  type Phrase,
  type PlayScore,
} from "../../boundary/playScore";
import type { SoundCatalogEntry } from "./catalog";
import { matchLevel, recordedRate, renderPhrase, type Layer } from "./playMix";

interface Transport {
  start: number;
  beat: number;
  layers: Layer[];
  folder: string;
}

interface Voice {
  source: AudioBufferSourceNode;
  level: GainNode;
}

interface Playing extends Voice {
  start: number;
  end: number;
  priority: number;
}

export class PlayCues {
  private readonly ctx: AudioContext;
  private readonly output: GainNode;
  private readonly transport: Transport;
  private effect: Voice | undefined;
  private score: PlayScore | null | undefined;
  private active: Playing | undefined;
  readonly backing: GainNode;

  constructor(ctx: AudioContext, output: GainNode, transport: Transport) {
    this.ctx = ctx;
    this.output = output;
    this.transport = transport;
    this.backing = ctx.createGain();
    this.backing.connect(output);
    void loadPlayScore(ctx, transport.folder)
      .then((score) => {
        this.score = score;
      })
      .catch(() => { this.score = null; });
  }

  play(entry: SoundCatalogEntry, effects: GainNode): boolean {
    const score = this.score;
    const phrase =
      score?.plays[entry.name === "casualty" ? "koInjury" : entry.name];
    if (!score || !phrase) return false;
    const hasHit = phrase.effect[1] > 0;
    if (hasHit) this.hit(effects, score.bank, phrase);
    const { start, beat } = this.transport;
    const index = Math.max(
      0,
      Math.ceil((this.ctx.currentTime + 0.045 - start) / beat)
    );
    const at = start + index * beat;
    const end = at + phrase.beats * beat;
    if (!this.available(entry.priority, at)) return hasHit;
    const part = this.compose(score, phrase, index);
    if (!part || at <= this.ctx.currentTime + 0.015) return hasHit;
    this.schedule({ ...part, start: at, end, priority: entry.priority });
    return true;
  }

  get status() {
    if (this.score === null) return "error";
    return this.score ? "ready" : "loading";
  }

  get playing() {
    return (this.active?.end ?? 0) > this.ctx.currentTime;
  }

  get nextStart() {
    return this.active?.start ?? 0;
  }

  reset(start: number) {
    this.stop();
    this.transport.start = start;
  }

  private hit(effects: GainNode, bank: AudioBuffer, phrase: Phrase) {
    const now = this.ctx.currentTime;
    if (this.effect) this.fade(this.effect, now);
    const [offset, length] = phrase.effect;
    const rate = bank.sampleRate;
    const clip = this.ctx.createBuffer(
      2,
      Math.round((length * rate) / recordedRate),
      rate
    );
    const start = Math.round((offset * rate) / recordedRate);
    for (const channel of [0, 1]) {
      bank.copyFromChannel(clip.getChannelData(channel), channel, start);
    }
    const source = this.ctx.createBufferSource();
    const level = this.ctx.createGain();
    source.buffer = clip;
    level.gain.value = 0.64;
    source.connect(level).connect(effects);
    source.start(now);
    this.effect = { source, level };
  }

  private available(priority: number, at: number) {
    if (!this.active || priority > this.active.priority) return true;
    return at >= this.active.end + this.transport.beat;
  }

  private compose(score: PlayScore, phrase: Phrase, index: number) {
    const { beat, layers } = this.transport;
    const notes = phrase.byBeat[index % phrase.byBeat.length];
    if (!notes) return null;
    const rate = this.ctx.sampleRate;
    const frames = Math.round(beat * phrase.beats * rate);
    const buffer = this.ctx.createBuffer(2, frames, rate);
    renderPhrase(buffer, score, notes);
    const lead = Math.round(rate * beat);
    const gain = matchLevel(buffer, layers, {
      first: Math.round(index * beat * rate) - lead,
      frames: frames + lead,
      beat: lead,
    });
    if (gain <= 0.005) return null;
    const source = this.ctx.createBufferSource();
    const level = this.ctx.createGain();
    source.buffer = buffer;
    level.gain.value = gain;
    source.connect(level).connect(this.output);
    return { source, level };
  }

  private schedule(next: Playing) {
    const { start, end } = next;
    const gate = this.backing.gain;
    const out = start - 0.014;
    const previous = this.active;
    if (previous && previous.end > out) {
      this.fade(previous, out);
      gate.cancelScheduledValues(start + 0.001);
    } else {
      gate.setValueAtTime(1, out);
      gate.linearRampToValueAtTime(0, start);
    }
    gate.setValueAtTime(0, end);
    gate.linearRampToValueAtTime(1, end + 0.008);
    next.source.start(start);
    this.active = next;
  }

  private fade(playing: Voice, at: number) {
    const gain = playing.level.gain;
    gain.setValueAtTime(gain.value, at);
    gain.linearRampToValueAtTime(0, at + 0.012);
    playing.source.stop(at + 0.012);
  }

  stop() {
    const now = this.ctx.currentTime;
    if (this.effect) this.fade(this.effect, now);
    this.effect = undefined;
    if (this.active && this.active.end > now) this.fade(this.active, now);
    this.active = undefined;
    const gate = this.backing.gain;
    gate.cancelScheduledValues(now);
    gate.setValueAtTime(gate.value, now);
    gate.linearRampToValueAtTime(1, now + 0.012);
  }
}

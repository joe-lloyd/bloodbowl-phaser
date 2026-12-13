import type { Note, PlayScore } from "../../boundary/playScore";

export interface Layer {
  source: AudioBufferSourceNode;
  gain: AudioParam;
  index: number;
}

export const recordedRate = 44_100;

interface Window {
  first: number;
  frames: number;
  beat: number;
}

function addNote(buffer: AudioBuffer, bank: AudioBuffer, note: Note) {
  const [offset, delay, duration, left, right] = note;
  const scale = buffer.sampleRate / recordedRate;
  const start = Math.round(delay * scale);
  const clip = Math.round(offset * scale);
  const length = Math.min(
    Math.round(duration * scale),
    buffer.length - start,
    bank.length - clip
  );
  const release = Math.min(length * 0.28, buffer.sampleRate * 0.043);
  for (const [channel, amount] of [left, right].entries()) {
    const input = bank.getChannelData(channel);
    const output = buffer.getChannelData(channel);
    for (let i = 0; i < length; i++) {
      const gain = amount * Math.min(1, (length - i) / release);
      output[start + i] =
        (output[start + i] ?? 0) + gain * (input[clip + i] ?? 0);
    }
  }
}

export function renderPhrase(
  buffer: AudioBuffer,
  score: PlayScore,
  notes: number[]
) {
  for (const id of notes) {
    const note = score.notes[id];
    if (note) addNote(buffer, score.bank, note);
  }
}

function excerpt(layers: Layer[], window: Window, channel: number) {
  const mix = new Float32Array(window.frames);
  const stem = new Float32Array(window.frames);
  for (const { source, gain } of layers) {
    const audio = source.buffer;
    if (!audio || !gain.value) continue;
    const start = (window.first + audio.length) % audio.length;
    audio.copyFromChannel(stem, channel, start);
    if (start + stem.length > audio.length) {
      audio.copyFromChannel(stem.subarray(audio.length - start), channel);
    }
    const amount = gain.value;
    for (let i = 0; i < mix.length; i++) {
      mix[i] = (mix[i] ?? 0) + (stem[i] ?? 0) * amount;
    }
  }
  return mix;
}

function measure(samples: Float32Array, rate: number) {
  const block = Math.round(rate * 0.08);
  const bass = 1 - Math.exp((-2 * Math.PI * 65) / rate);
  const treble = 1 - Math.exp((-2 * Math.PI * 2050) / rate);
  let low = 0,
    mid = 0,
    total = 0,
    loudest = 0,
    energy = 0;
  let count = 0;
  for (const sample of samples) {
    low += (sample - low) * bass;
    mid += (sample - mid) * treble;
    const weighted = sample - low + 0.54 * (sample - mid);
    energy += weighted * weighted;
    total += weighted * weighted;
    count++;
    if (count < block) continue;
    loudest = Math.max(loudest, energy);
    energy = 0;
    count = 0;
  }
  return {
    rms: Math.sqrt(total / samples.length),
    attack: Math.sqrt(Math.max(loudest, energy) / block),
  };
}

export function matchLevel(
  buffer: AudioBuffer,
  layers: Layer[],
  window: Window
) {
  let gain = 1.5;
  for (let channel = 0; channel < 2; channel++) {
    const bed = excerpt(layers, window, channel);
    const around = measure(bed, buffer.sampleRate);
    const entry = measure(bed.subarray(0, window.beat * 2), buffer.sampleRate);
    const cue = measure(buffer.getChannelData(channel), buffer.sampleRate);
    const target = Math.min(around.rms * 0.85, entry.rms * 0.93);
    gain = Math.min(
      gain,
      target / Math.max(cue.rms, 0.001),
      around.attack / Math.max(0.001, cue.attack)
    );
  }
  return gain;
}

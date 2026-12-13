import {
  combine,
  noiseBurst,
  noiseSweep,
  tone,
  type PlaybackUnit,
} from "./synth";

export type SoundName =
  | "select"
  | "step"
  | "turn"
  | "invalid"
  | "skill"
  | "reroll"
  | "diceRoll"
  | "twoDice"
  | "threeDice"
  | "blockImpact"
  | "pushback"
  | "knockdown"
  | "kickoff"
  | "ballBounce"
  | "catch"
  | "fumble"
  | "pass"
  | "turnoverWhistle"
  | "touchdown"
  | "koInjury"
  | "casualty"
  | "foul"
  | "sendOff"
  | "endOfHalf"
  | "fullTime"
  | "interception";

export interface SoundCatalogEntry {
  name: SoundName;

  label: string;

  samples: SampleUrls;

  build: (ctx: AudioContext, dest: AudioNode) => PlaybackUnit;

  durationMs: number;

  priority: number;

  minRetriggerMs: number;
}

type SampleUrls = readonly [string, ...string[]];

const sounds = (name: string, ...more: string[]): SampleUrls => [
  `/assets/sounds/${name}.mp3`,
  ...more.map((n) => `/assets/sounds/${n}.mp3`),
];

export const ironDrive = (name: string) =>
  `/assets/sounds/iron-drive/${name}.mp3`;

export const classicSound = (name: string) =>
  `/assets/sounds/classic/${name}.mp3`;

const entry = (
  partial: Omit<SoundCatalogEntry, "durationMs"> &
    Partial<Pick<SoundCatalogEntry, "durationMs">>
): SoundCatalogEntry => ({
  durationMs: 500,
  ...partial,
});

function roll(name: "diceRoll" | "twoDice" | "threeDice", count: number) {
  return entry({
    name,
    samples: [classicSound(`dice-roll-${String(count)}`)],
    label: count === 1 ? "One die" : `${String(count)} dice`,
    priority: 10,
    minRetriggerMs: 150,
    durationMs: 850,
    build: (ctx, dest) => {
      const units: PlaybackUnit[] = [];
      for (let die = 0; die < count; die++) {
        for (const delay of [0, 0.16, 0.27, 0.34, 0.39]) {
          units.push(
            noiseBurst(ctx, dest, {
              filterType: "bandpass",
              freq: 720 + Math.random() * 620,
              Q: 1.6,
              attack: 0.001,
              decay: 0.05,
              gain: 0.6 - delay,
              delay: die * 0.065 + delay,
            })
          );
        }
      }
      return combine(units);
    },
  });
}

function cue(name: SoundName, label: string, gap: number) {
  return entry({
    name,
    label,
    samples:
      name === "step"
        ? sounds("step-1", "step-2", "step-3")
        : [classicSound(name)],
    priority: 5,
    minRetriggerMs: gap,
    build: (ctx, dest) =>
      tone(ctx, dest, { freq: 660, decay: 0.1, gain: 0.12 }),
  });
}

function whistle(name: "endOfHalf" | "fullTime", label: string) {
  return entry({
    name,
    samples: sounds("final-whistle"),
    label,
    priority: 110,
    minRetriggerMs: 2000,
    durationMs: 700,
    build: (ctx, dest) =>
      tone(ctx, dest, {
        type: "triangle",
        freq: 1580,
        attack: 0.03,
        decay: 0.55,
        gain: 0.24,
        vibratoRate: 22,
        vibratoDepth: 32,
      }),
  });
}

function catchSound(name: "catch" | "interception", label: string, priority: number) {
  return entry({
    name,
    samples: [classicSound("catch-1"), classicSound("catch-2")],
    label,
    priority,
    minRetriggerMs: 150,
    durationMs: 200,
    build: (ctx, dest) =>
      combine([
        tone(ctx, dest, {
          type: "triangle",
          freq: 1000,
          attack: 0.002,
          decay: 0.09,
          gain: 0.9,
        }),
        noiseBurst(ctx, dest, {
          filterType: "highpass",
          freq: 4000,
          Q: 0.7,
          attack: 0.001,
          decay: 0.03,
          gain: 0.5,
        }),
      ]),
  });
}

export const CATALOG: Record<SoundName, SoundCatalogEntry> = {
  select: cue("select", "Select player", 120),
  step: cue("step", "Footwork", 85),
  turn: cue("turn", "New turn", 600),
  skill: cue("skill", "Skill", 450),
  reroll: cue("reroll", "Reroll", 450),
  invalid: cue("invalid", "Invalid placement", 250),
  diceRoll: roll("diceRoll", 1),
  twoDice: roll("twoDice", 2),
  threeDice: roll("threeDice", 3),
  blockImpact: entry({
    name: "blockImpact",
    samples: sounds(
      "block-impact-1",
      "block-impact-2",
      "block-impact-3",
      "block-impact-4"
    ),
    label: "Block Impact",
    priority: 45,
    minRetriggerMs: 250,
    durationMs: 380,
    build: (ctx, dest) =>
      combine([
        tone(ctx, dest, {
          type: "sine",
          freq: 80,
          attack: 0.001,
          decay: 0.16,
          gain: 1.8,
        }),
        tone(ctx, dest, {
          type: "sine",
          freq: 120,
          attack: 0.001,
          decay: 0.08,
          gain: 1,
        }),
        noiseBurst(ctx, dest, {
          filterType: "bandpass",
          freq: 1800,
          Q: 0.6,
          attack: 0.001,
          decay: 0.05,
          gain: 0.8,
        }),
      ]),
  }),
  pushback: entry({
    name: "pushback",
    samples: sounds("pushback-1", "pushback-2"),
    label: "Crowd surf",
    priority: 78,
    minRetriggerMs: 250,
    durationMs: 300,
    build: (ctx, dest) =>
      noiseBurst(ctx, dest, {
        filterType: "lowpass",
        freq: 1200,
        Q: 0.5,
        attack: 0.005,
        decay: 0.16,
        gain: 0.8,
      }),
  }),
  knockdown: entry({
    name: "knockdown",
    samples: sounds("knockdown-1", "knockdown-2"),
    label: "Knockdown",
    priority: 50,
    minRetriggerMs: 300,
    durationMs: 380,
    build: (ctx, dest) =>
      combine([
        tone(ctx, dest, {
          type: "sine",
          freq: 95,
          attack: 0.002,
          decay: 0.28,
          gain: 1.7,
        }),
        noiseBurst(ctx, dest, {
          filterType: "lowpass",
          freq: 400,
          Q: 0.7,
          attack: 0.001,
          decay: 0.12,
          gain: 0.6,
        }),
      ]),
  }),
  kickoff: entry({
    name: "kickoff",
    samples: sounds("kickoff"),
    label: "Kick-off",
    priority: 30,
    minRetriggerMs: 400,
    durationMs: 380,
    build: (ctx, dest) =>
      combine([
        tone(ctx, dest, {
          type: "sine",
          freq: 196,
          attack: 0.003,
          decay: 0.09,
          gain: 1.1,
        }),
        noiseBurst(ctx, dest, {
          filterType: "highpass",
          freq: 1500,
          Q: 0.6,
          attack: 0.002,
          decay: 0.2,
          gain: 0.4,
        }),
      ]),
  }),
  ballBounce: entry({
    name: "ballBounce",
    samples: sounds(
      "ball-bounce-1",
      "ball-bounce-2",
      "ball-bounce-3",
      "ball-bounce-4"
    ),
    label: "Ball Bounce",
    priority: 20,
    minRetriggerMs: 150,
    durationMs: 220,
    build: (ctx, dest) =>
      tone(ctx, dest, {
        type: "sine",
        freq: 900,
        endFreq: 650,
        attack: 0.002,
        decay: 0.09,
        gain: 0.9,
      }),
  }),
  catch: catchSound("catch", "Catch", 25),
  interception: catchSound("interception", "Interception", 85),
  fumble: entry({
    name: "fumble",
    samples: [classicSound("fumble")],
    label: "Fumble",
    priority: 40,
    minRetriggerMs: 300,
    durationMs: 420,
    build: (ctx, dest) =>
      tone(ctx, dest, {
        type: "square",
        freq: 500,
        endFreq: 90,
        attack: 0.005,
        decay: 0.35,
        gain: 0.8,
      }),
  }),
  pass: entry({
    name: "pass",
    samples: sounds("pass-1", "pass-2"),
    label: "Pass",
    priority: 20,
    minRetriggerMs: 200,
    durationMs: 320,
    build: (ctx, dest) =>
      noiseSweep(ctx, dest, {
        filterType: "bandpass",
        fromFreq: 400,
        toFreq: 3500,
        duration: 0.28,
        Q: 1.2,
        gain: 0.9,
      }),
  }),
  turnoverWhistle: entry({
    name: "turnoverWhistle",
    samples: [ironDrive("turnover-fall")],
    label: "Turnover",
    priority: 80,
    minRetriggerMs: 800,
    durationMs: 1100,

    build: (ctx, dest) =>
      combine([
        tone(ctx, dest, {
          type: "triangle",
          freq: 220,
          endFreq: 110,
          attack: 0.01,
          decay: 0.95,
          gain: 0.36,
        }),
        tone(ctx, dest, {
          type: "triangle",
          freq: 165,
          endFreq: 82,
          attack: 0.01,
          decay: 0.95,
          gain: 0.36,
        }),
      ]),
  }),
  touchdown: entry({
    name: "touchdown",
    samples: [ironDrive("stadium-lead")],
    label: "Touchdown",
    priority: 100,
    minRetriggerMs: 1500,
    durationMs: 1100,
    build: (ctx, dest) => {
      const roar = noiseSweep(ctx, dest, {
        filterType: "lowpass",
        fromFreq: 500,
        toFreq: 2200,
        duration: 1,
        Q: 0.6,
        gain: 1.1,
        attack: 0.15,
      });
      const shouts: PlaybackUnit[] = [];
      for (let i = 0; i < 6; i++) {
        shouts.push(
          tone(ctx, dest, {
            type: "sawtooth",
            freq: 300 + Math.random() * 500,
            attack: 0.02,
            decay: 0.3 + Math.random() * 0.3,
            gain: 0.25,
            delay: Math.random() * 0.6,
          })
        );
      }
      return combine([roar, ...shouts]);
    },
  }),
  koInjury: entry({
    name: "koInjury",
    samples: [classicSound("injury-hit")],
    label: "KO / Injury",
    priority: 60,
    minRetriggerMs: 500,
    durationMs: 500,
    build: (ctx, dest) =>
      combine([
        noiseBurst(ctx, dest, {
          filterType: "bandpass",
          freq: 950,
          Q: 0.5,
          attack: 0.001,
          decay: 0.05,
          gain: 1.1,
        }),
        tone(ctx, dest, {
          type: "sine",
          freq: 220,
          endFreq: 60,
          attack: 0.002,
          decay: 0.35,
          gain: 1,
          delay: 0.02,
        }),
      ]),
  }),
  casualty: entry({
    name: "casualty",
    samples: [ironDrive("casualty-sustain")],
    label: "Casualty riff",
    priority: 75,
    minRetriggerMs: 500,
    durationMs: 1200,
    build: (ctx, dest) =>
      tone(ctx, dest, {
        type: "triangle",
        freq: 74,
        endFreq: 69,
        decay: 1.1,
        gain: 0.4,
      }),
  }),
  foul: entry({
    name: "foul",
    samples: sounds("foul-whistle"),
    label: "Foul",
    priority: 70,
    minRetriggerMs: 500,
    durationMs: 380,
    build: (ctx, dest) =>
      combine([
        tone(ctx, dest, {
          type: "sine",
          freq: 73,
          attack: 0.002,
          decay: 0.16,
          gain: 1.2,
        }),
        noiseBurst(ctx, dest, {
          filterType: "bandpass",
          freq: 1600,
          Q: 0.6,
          attack: 0.001,
          decay: 0.08,
          gain: 0.24,
        }),
      ]),
  }),
  sendOff: entry({
    name: "sendOff",
    samples: sounds("send-off-whistle"),
    label: "Send-off",
    priority: 90,
    minRetriggerMs: 800,
    durationMs: 950,

    build: (ctx, dest) =>
      tone(ctx, dest, {
        type: "triangle",
        freq: 1620,
        attack: 0.03,
        decay: 0.85,
        gain: 0.24,
        vibratoRate: 24,
        vibratoDepth: 34,
      }),
  }),
  endOfHalf: whistle("endOfHalf", "Halftime"),
  fullTime: whistle("fullTime", "Full time"),
};

export const CATALOG_ENTRIES: SoundCatalogEntry[] = Object.values(CATALOG);

export const clacks: SampleUrls = [
  classicSound("dice-clack-1"),
  classicSound("dice-clack-2"),
  classicSound("dice-clack-3"),
];
export const SAMPLE_URLS = [
  ...CATALOG_ENTRIES.flatMap((item) => item.samples),
  ...clacks,
  classicSound("tap"),
  classicSound("coin"),
];

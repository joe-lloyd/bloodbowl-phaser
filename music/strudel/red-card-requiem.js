setcpm(168 / 4)
samples('./audio/strudel.json')
const PACK = 'project://folder/overtime/'
const overtime = await fetch(PACK + 'overtime.mjs')
  .then((res) => res.text())
  .then((code) => import(URL.createObjectURL(new Blob([code], {type: 'text/javascript'}))))
  .then((pack) => pack.register(globalThis, PACK))

const BPM = 168
const DOTTED_EIGHTH = 45 / BPM
const PLAY_LAYER = 'song'
const FORM = ['I', 'A', 'V', 'B', 'C', 'H', 'T', 'G', 'A2', 'W', 'D', 'D2', 'C2', 'B2', 'F', 'X']
const LAYER_OF = {A: 'drive', B: 'final', C: 'drive', D: 'final', F: 'final', G: 'menu', H: 'final', I: 'menu', T: 'final', V: 'drive', W: 'drive', X: 'final'}

const letter = (name) => name.replace(/[0-9]+$/, '')
const lookup = (table, name) => {
  const value = table[name] ?? table[letter(name)]
  return typeof value === 'string' ? lookup(table, value) : value
}
const part = (sections) => arrange(...FORM.map((name) => [4, lookup(sections, name) ?? silence]))
const layerOf = (name) => (PLAY_LAYER === 'song' ? LAYER_OF[letter(name)] : PLAY_LAYER)
const level = (base, sections = {}) => arrange(...FORM.map((name) => [4, pure(base * (lookup(sections, name) ?? 1))]))
const byDrum = (levels) => (value) => ({...value, gain: value.gain * (levels[value.s] ?? 1)})

const steps = (hap) => hap.whole.end.sub(hap.whole.begin).valueOf() * 16
const mute = (longest) => (hap) => hap.withValue((value) => ({...value, clip: Math.min(steps(hap) - .08, longest) / steps(hap)}))
const only = (names) => arrange(...FORM.map((name) => [4, pure(names.includes(name) ? 1 : 0)]))

const BUS = {chip: 101, clean: 102, guest: 103, pulse: 104, guitar: 105, bass: 106, kit: 107, cym: 108, lead: 109, blast: 110, edge: 111, scream: 112, air: 113, feature: 114}
const SCENES = {menu: [1, 0, 0], drive: [0.83, 0.72, 0], final: [0.76, 0.82, 0.92]}
const BOOST = {D: [1, 0.96, 0.72], D2: [1, 0.98, 0.8]}
await overtime.mix({
  bpm: BPM,
  buses: [
    {orbit: BUS.chip, kind: 'solo', scale: [0.674014, 0.286148], echo: 0.15, width: 1, weights: [0.45, 0.088, 0.08]},
    {orbit: BUS.scream, kind: 'solo', scale: [0.196898, 0.182771], echo: 0.15, width: 1, weights: [0, 0, 0.143]},
    {orbit: BUS.lead, kind: 'solo', scale: [0.512159, 0.289824], echo: 0.25, width: 1, weights: [0.23, 0.36, 0.076]},
    {orbit: BUS.guest, kind: 'solo', scale: [0.611467, 0.28373], echo: 0.15, width: 1, weights: [0.37, 0.105, 0.05]},
    {orbit: BUS.clean, kind: 'solo', scale: [0.716625, 0.286559], echo: 0.25, width: 1, weights: [0.32, 0.058, 0]},
    {orbit: BUS.kit, kind: 'drums', scale: [0.643729, 0.26727], echo: 0, width: 1, weights: [0, 0.89, 0]},
    {orbit: BUS.blast, kind: 'drums', scale: [0.352358, 0.245749], echo: 0, width: 1, weights: [0, 0, 0.67]},
    {orbit: BUS.cym, kind: 'drums', scale: [0.170423, 0.229174], echo: 0, width: 1, weights: [0, 0.175, 0]},
    {orbit: BUS.guitar, kind: 'guitar', scale: [0.892656, 0.290233], echo: 0, width: 1, weights: [0.31, 1.08, 0.12]},
    {orbit: BUS.edge, kind: 'guitar', scale: [0.429294, 0.27], echo: 0, width: 1, weights: [0, 0.057, 0.69]},
    {orbit: BUS.bass, kind: 'bass', scale: [0.752427, 0.284643], echo: 0, width: 1, weights: [0, 0.52, 0]},
    {orbit: BUS.pulse, kind: 'plain', scale: [0.658375, 0.280271], echo: 0, width: 1, weights: [0.88, 0, 0]},
    {orbit: BUS.air, kind: 'plain', scale: [0.121009, 0.156844], echo: 0, width: 1, weights: [0.062, 0.14, 0.037]},
  ],
  feature: null,
  layers: [0.443382, 0.467598, 0.477309],
  final: 0.719068,
  sections: FORM.map((name) => SCENES[layerOf(name)].map((gain, j) => gain * (BOOST[name]?.[j] ?? 1))),
})

chip: note(part({
  I: "<[a4@2 d5 e5 f5@2 e5 d5] [c5@2 bb4@2 a4 g4 f4@2] [f4 a4@2 c5 d5@2 f5 g5] [e5@3 c5 a4@2 g4 a4]>",
  A: 'I',
  V: 'I',
  B: `<
    [g4 d5 g5 g5 d5 g5 d6 g5]
    [bb4 f5 bb5 bb5 f5 bb5 f6 bb5]
    [d4 a4 d5 f5 a4 d5 a5 d5]
    [a4 e5 a5 a5 e5 a5 e6 a5]
  >`,
  C: "<[d5@2 f5 g5 a5@3 g5] [f5 e5 d5@2 c5@2 e5@2] [f5@3 e5 d5 c5 a4 c5] [d5@2 e5 f5 e5@2 db5@2]>",
  H: 'C',
  T: `<
    [d4 a4 d5 f5 a4 d5 a5 d5]
    [bb4 f5 bb5 bb5 f5 bb5 f6 bb5]
    [f4 c5 f5 f5 c5 f5 c6 f5]
    [c5 g5 c6 c6 g5 c6 g6 c6]
  >`,
  G: 'B',
  W: `<
    [g4 d5 g5 g5 d5 g5 d6 g5]
    [bb4 f5 bb5 bb5 f5 bb5 f6 bb5]
    [d4 a4 d5 f5 a4 d5 a5 d5]
    [a4 e5 a5 ~ ~ ~ ~ ~]
  >`,
  D: "<[a4 d5 f5 e5] [c5 bb4 a4 f4] [f4 a4@2 ~ d5@2 f5 ~] [e5 ~ a4 g4]>",
  D2: "<[a4@2 d5 e5 f5@2 e5 d5] [c5@2 bb4@2 a4 g4 f4@2] [f4 a4@2 c5 d5@2 f5 g5] [e5@2 ~ c5 a4@2 g4 a4]>",
  F: 'C',
  X: 'C',
})).s("ot_chip").n(0).gain(level(0.7637, {A: 1.85, C: 1.85, D: 0.45, D2: 0.65, F: 1.85, H: 1.4, I: 1.85, V: 1.4, X: 1.85})).pan(0.458).orbit(BUS.chip).postgain(1)

chipEcho: note(part({
  I: "<[~ a5 ~@7 f6 ~@6] [~ c6 ~@3 bb5 ~@7 f5 ~@2] [~@3 a5 ~@5 d6 ~@6] [~ e6 ~@7 a5 ~@6]>",
  A: `<
    [~ a5 ~@5 e6 ~ f6 ~@3 e6 ~@2]
    [~ c6 ~@3 bb5 ~@7 f5 ~@2]
    [~ f5 ~ a5 ~@3 c6 ~ d6 ~@3 f6 ~@2]
    [~ e6 ~@5 c6 ~ a5 ~@3 g5 ~@2]
  >`,
  V: 'I',
  C: `<
    [~ d6 ~@5 g6 ~ a6 ~@6]
    [~ f6 ~@3 d6 ~@3 c6 ~@3 e6 ~@2]
    [~ f6 ~@5 e6 ~@5 a5 ~@2]
    [~ d6 ~@5 f6 ~ e6 ~@3 db6 ~@2]
  >`,
  H: "<[~ d6 ~@7 a6 ~@6] [~@5 d6 ~@3 c6 ~@3 e6 ~@2] [~ f6 ~@14] [~ d6 ~@7 e6 ~@3 db6 ~@2]>",
  T: `<
    [~ d5 ~@5 f6 ~@5 a6 ~@2]
    [~ bb5 ~@5 bb6 ~@5 f7 ~@2]
    [~ f5 ~@5 f6 ~@5 c7 ~@2]
    [~ c6 ~@5 c7 ~@5 g7 ~@2]
  >`,
  F: 'H',
  X: 'H',
})).s("ot_chip").n(0).gain(level(0.4525, {H: 0.75, T: 0.55, V: 0.75})).pan(0.659).orbit(BUS.chip).postgain(1)

chipLow: note(part({
  C: "<[d4 f4 a4 ~] [f4 d4 c4 e4] [f4 ~ d4 a3] [d4 e4 e4 db4]>",
  F: 'C',
  X: 'C',
})).s("ot_chip").n(0).gain(level(0.6505)).pan(0.604).orbit(BUS.chip).postgain(1)

chipArp: note(part({
  B: `<
    [~ g4 ~ d5 ~ g5 ~ d5 ~ g4 ~ g5 ~ d5 ~ g4]
    [~ f5 ~ bb5 ~ f5 ~ bb4 ~ bb5 ~ f5 ~ bb4 ~ bb4]
    [~ d5 ~ a4 ~ d4 ~ d5 ~ a4 ~ d4 ~ d4 ~ a4]
    [~ e5 ~ a4 ~ a5 ~ e5 ~ a4 ~ a4 ~ e5 ~ a5]
  >`,
  T: `<
    [~ d4 ~ a4 ~ d5 ~ a4 ~ d4 ~ d5 ~ a4 ~ d4]
    [~ f5 ~ bb5 ~ f5 ~ bb4 ~ bb5 ~ f5 ~ bb4 ~ bb4]
    [~ f5 ~ c5 ~ f4 ~ f5 ~ c5 ~ f4 ~ f4 ~ c5]
    [~ g5 ~ c5 ~ c6 ~ g5 ~ c5 ~ c5 ~ g5 ~ c6]
  >`,
  F: `<
    [~ bb4 ~ f5 ~ bb5 ~ f5 ~ bb4 ~ bb5 ~ f5 ~ bb4]
    [~ g5 ~ c6 ~ g5 ~ c5 ~ c6 ~ g5 ~ c5 ~ c5]
    [~ d5 ~ a4 ~ d4 ~ d5 ~ a4 ~ d4 ~ d4 ~ a4]
    [~ c5 ~ f4 ~ f5 ~ c5 ~ f4 ~ f4 ~ c5 ~ f5]
  >`,
})).s("ot_chip").n(0).gain(level(0.24)).orbit(BUS.chip).postgain(1)

lead: note(part({
  A: "<[~ ~ ~ ~ f6@2 e6 d6] [~ ~ ~ ~ a5 g5 f5@2] [~ ~ ~ ~ d6@2 f6 g6] [e6@3 c6 a5@2 g5 a5]>",
  V: "<~ [~ ~ ~ ~ a5 g5 f5@2] ~ [e6@3 c6 a5@2 g5 a5]>",
  B: 'V',
  C: "<[d6@2 f6 g6 a6@3 g6] [~ d6 c6 e6] [f6@3 e6 d6 c6 a5 c6] [~ ~ e6 f6 e6@2 db6@2]>",
  H: `<
    [d6@6 f7 f6@2 g6@3 a6@9 g6@3]
    [f7 f6@2 e6@3 d6@6 c6@6 e6@6]
    [f6@9 e6@3 d7 d6@2 c6@3 a6 a5@2 c6@3]
    [d6@6 e7 e6@2 f6@3 e6@6 db6@6]
  >`,
  T: `<
    [d6 d5@2 a5@3 d7 d6@2 a5@3 d7 d6@2 e6@3 d7 d6@2 a5@3]
    [~@6 bb7 bb6@2 f6@3 bb7 bb6@2 c7@3 bb7 bb6@2 f6@3]
    [f6 f5@2 c6@3 f7 f6@2 c6@3 f7 f6@2 g6@3 f7 f6@2 c6@3]
    [~@6 c8 c7@2 g6@3 c8 c7@2 d7@3 c8 c7@2 g6@3]
  >`,
  W: "<[g5 d6 g6 d6 g6 a6 g6 d6] [bb5 f6 bb6 f6 bb6 c7 bb6 f6] [d5 a5 d6 a5 d6 e6 d6 a5] d6>",
  F: 'H',
  X: "<[d6@2 f6 g6 a6@3 g6] [f6 e6 d6@2 c6@2 e6@2] [f6@3 e6 d6 c6 a5 c6] [d6@2 e6 f6 e6@2 db6@2]>",
})).s("ot_voice").n(0).glide(part({
  A: "<[~ ~ ~ ~ -8@2 1 2] [~ ~ ~ ~ 5 2 2@2] [~ ~ ~ ~ -8@2 -3 -2] [3@3 4 3@2 2 -2]>",
  V: "<~ [~ ~ ~ ~ 0 2 2@2] ~ [-8@3 4 3@2 2 -2]>",
  B: 'V',
  C: "<[-5@2 -3 -2 -2@3 2] [~ 5 2 -4] [-1@3 1 2 2 3 -3] [~ ~ -4 -1 1@2 3@2]>",
  H: `<
    [-1@6 -8 8@2 -2@3 -2@9 2@3]
    [-8 8@2 1@3 2@6 2@6 -4@6]
    [-1@9 1@3 -8 8@2 2@3 -8 8@2 -3@3]
    [-2@6 -8 8@2 -1@3 1@6 3@6]
  >`,
  T: `<
    [-1 8@2 -7@3 -8 8@2 5@3 -8 8@2 -2@3 -8 8@2 5@3]
    [~@6 -8 8@2 5@3 -8 8@2 -2@3 -8 8@2 5@3]
    [0 8@2 -7@3 -8 8@2 5@3 -8 8@2 -2@3 -8 8@2 5@3]
    [~@6 -8 8@2 5@3 -8 8@2 -2@3 -8 8@2 5@3]
  >`,
  A2: "<[~ ~ ~ ~ 2@2 1 2] [~ ~ ~ ~ 5 2 2@2] [~ ~ ~ ~ -8@2 -3 -2] [3@3 4 3@2 2 -2]>",
  W: "<[2 -7 -5 5 -5 -2 2 5] [4 -7 -5 5 -5 -2 2 5] [8 -7 -5 5 -5 -2 2 5] -5>",
  B2: "<~ [~ ~ ~ ~ 4 2 2@2] ~ [-8@3 4 3@2 2 -2]>",
  F: `<
    [-5@6 -8 8@2 -2@3 -2@9 2@3]
    [-8 8@2 1@3 2@6 2@6 -4@6]
    [-1@9 1@3 -8 8@2 2@3 -8 8@2 -3@3]
    [-2@6 -8 8@2 -1@3 1@6 3@6]
  >`,
  X: "<[-1@2 -3 -2 -2@3 2] [2 1 2@2 2@2 -4@2] [-1@3 1 2 2 3 -3] [-2@2 -2 -1 1@2 3@2]>",
})).accent(part({
  A: "<[~ ~ ~ ~ 1@2 1 0] [~ ~ ~ ~ 0 0 1@2] [~ ~ ~ ~ 1@2 1 0] [1@3 0 1@2 1 0]>",
  V: "<~ [~ ~ ~ ~ 0 0 1@2] ~ [1@3 0 1@2 1 0]>",
  B: 'V',
  C: "<[1@2 0 0 1@3 0] [~ 1 1 1] [1@3 0 0 0 1 0] [~ ~ 0 0 1@2 1@2]>",
  H: `<
    [1@6 0 0@2 0@3 1@9 0@3]
    [0 0@2 0@3 1@6 1@6 1@6]
    [1@9 0@3 0 0@2 0@3 0 0@2 0@3]
    [1@6 0 0@2 0@3 1@6 1@6]
  >`,
  T: "<[0 0@2 0@3 0 0@2 0@3 0 0@2 0@3 0 0@2 0@3] [~@6 0 0@2 0@3 0 0@2 0@3 0 0@2 0@3]>",
  W: "<[0 0 0 0 0 0 1 0]!3 1>",
  F: 'H',
  X: "<[1@2 0 0 1@3 0] [0 0 1@2 1@2 1@2] [1@3 0 0 0 1 0] [1@2 0 0 1@2 1@2]>",
})).gain(level(1, {A: 0.8, B: 0.8, V: 0.8, W: 0.8})).orbit(BUS.lead).postgain(1)

scream: note(part({
  B: "<~ [~ ~ ~ ~ ~ g6 f6 ~] ~ [e7 ~ ~ c7 ~ ~ g6 ~]>",
  C: "<[d7 ~ ~ g7 ~ ~ ~ ~] [~ ~ ~ e7] [f7 ~ ~ e7 ~ c7 a6 ~] [~ ~ ~ f7 ~ ~ db7 ~]>",
  H: "<[d7 ~ ~ g7 ~ ~ ~ ~] [~ ~ ~ e7] [f7 ~ ~ e7 ~ c7 ~ ~] [d7 ~ ~ f7 ~ ~ db7 ~]>",
  T: "<[~ ~ ~ a6 ~ e7 ~ ~] [~ ~ ~ f7 ~ c8 ~ ~] [~ ~ ~ c7 ~ g7 ~ ~] [~ ~ ~ g7 ~ d8 ~ ~]>",
  F: 'H',
})).s("ot_voice").n(0).glide(-7).accent(1).gain(level(1.188)).pan(0.638).orbit(BUS.scream).postgain(1)

carnyx: note(part({
  I: "<~ [c5@2 bb4@2 a4 g4 f4@2] ~ [e5@3 c5 a4@2 g4 a4]>",
  A: "<~ [~ ~ ~ ~ a4 g4 f4@2] ~ [~ ~ ~ ~ a4@2 g4 a4]>",
  V: "<[a4@2 d5@3 ~ f5@2] [c5@2 bb4@2 ~@4] [f4 a4@2 c5 d5@3 ~] [e5@3 ~ a4@3 ~]>",
  B: "<[d5@3 c5 bb4@2 a4 g4] [bb4 c5 db5 f5 bb5@4] [d5@2 c5 a4 g4@2 f4@2] [b4@2 c5 b4 a4@4]>",
  C: "<~ [f5 e5 d5@2 c5@2 e5@2] ~ [d5@2 e5 f5 e5@2 db5@2]>",
  H: "<[d5@2 f5 g5 a5@3 g5] [f5 e5 d5@2 c5@2 e5@2] [f5@3 e5 d5 c5 a4 c5] [d5@2 e5 f5 e5@2 db5@2]>",
  T: "<[a4@3 g4 f4@2 e4 d4] [bb4 c5 db5 f5 bb5@4] [f5@2 eb5 c5 bb4@2 ab4@2] [d5@2 eb5 d5 c5@4]>",
  G: "<[g4@3 d5@2 ~@3] [bb4@2 f5@4 ~@2] [a4 d5@4 ~@3] [e5@2 c#5 a4@3 ~@2]>",
  W: "<[d5@3 c5 bb4@2 a4 g4] [bb4 c5 db5 f5 bb5@4] [d5@2 c5 a4 g4@2 f4@2] ~>",
  D: "<~ [~ c5 bb4 ~] [~ a4@2 ~ d5@2 ~ ~] [e5 a4]>",
  D2: "<~ [f4@3 ~ a4@2 ~@2] ~ [~ e5@2 d5@3 ~@2]>",
  F: "<[~ ~ ~ ~ a5@3 g5] [~ ~ c5 e5] [~ ~ ~ ~ d5 c5 a4 c5] [~ ~ e5 db5]>",
  X: "<[d5@4 ~@4] [~ ~ c5 e5] [f5@3 ~ d5@2 ~@2] [~ ~ e5 db5]>",
})).s("ot_carnyx").n(1).accent(only(['B', 'B2', 'T', 'H', 'D', 'D2', 'F', 'X'])).gain(level(2.48, {A: 0.6, C: 0.6, D: 0.25, F: 0.6, H: 0.45, I: 0.6, W: 0.6, X: 0.6})).pan(0.561).orbit(BUS.guest).postgain(1)

call: note(part({
  I: "<d3 ~ a2 ~>",
  D: "<[d3@3 ~] ~ ~ ~>",
  D2: "<[d3@3 ~ d3@2 ~@2] ~ [a2 d3] ~>",
})).s("ot_carnyx").accent(1).gain(level(1.25, {D: 1.15, D2: 1.15})).pan(0.5).orbit(BUS.guest).postgain(1)

clean: note(part({
  I: `<
    [d3 ~ a3 ~@2 f4 ~@2 d4 ~@2 a3 ~@2 a4 ~]
    [bb3 ~ f4 ~@2 d5 ~@2 bb4 ~@2 f4 ~@2 f5 ~]
    [f3 ~ c4 ~@2 a4 ~@2 f4 ~@2 c4 ~@2 c5 ~]
    [c4 ~ g4 ~@2 e5 ~@2 c5 ~@2 g4 ~@2 g5 ~]
  >`,
  A: 'I',
  V: 'I',
  B: `<
    [g3 ~ d4 ~@2 bb4 ~@2 g4 ~@2 d4 ~@2 d5 ~]
    [bb3 ~ f4 ~@2 d5 ~@2 bb4 ~@2 f4 ~@2 f5 ~]
    [d3 ~ a3 ~@2 f4 ~@2 d4 ~@2 a3 ~@2 a4 ~]
    [a3 ~ e4 ~@2 db5 ~@2 a4 ~@2 e4 ~@2 e5 ~]
  >`,
  C: `<
    [bb3 ~ f4 ~@2 d5 ~@2 bb4 ~@2 f4 ~@2 f5 ~]
    [c4 ~ g4 ~@2 e5 ~@2 c5 ~@2 g4 ~@2 g5 ~]
    [d3 ~ a3 ~@2 f4 ~@2 d4 ~@2 a3 ~@2 a4 ~]
    [f3 ~ c4 ~@2 a4 ~@2 f4 ~@2 c4 ~@2 c5 ~]
  >`,
  H: 'C',
  T: 'I',
  G: `<
    [g3 ~ d4 ~@2 bb4 ~@2 g4 ~@2 d4 ~@2 d5 ~]
    [bb3 ~@5 f4 ~@8 d5 ~@8 [bb4,f5] ~@3 a5 ~@4 [f4,c6] ~@4 f5 ~@3 f5 ~@5]
    [d3 ~ a3 ~@2 f4 ~@2 d4 ~@2 a3 ~@2 a4 ~]
    [a3 ~@5 e4 ~@8 db5 ~@8 [a4,e5] ~@3 ab5 ~@4 [e4,b5] ~@4 e5 ~@3 e5 ~@5]
  >`,
  W: `<
    [g3 ~ d4 ~@2 bb4 ~@2 g4 ~@2 d4 ~@2 d5 ~]
    [bb3 ~ f4 ~@2 d5 ~@2 bb4 ~@2 f4 ~@2 f5 ~]
    [d3 ~ a3 ~@2 f4 ~@2 d4 ~@2 a3 ~@2 a4 ~]
    [a3 e4 ~ ~ ~ ~ ~ ~]
  >`,
  F: 'C',
  X: 'C',
})).s("ot_clean").n(irand(3)).gain(level(0.54, {G: 2.75, I: 2.75, W: 2.75})).velocity("[1.2 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1]").orbit(BUS.clean).postgain(1)

pad: note(part({
  I: "<[[a3,f4,d4]] [[f4,d5,bb4]] [[c4,a4,f4]] [[g4,e5,c5]]>",
  A: 'I',
  V: 'I',
  B: "<[[d4,bb4,g4]] [[f4,d5,bb4]] [[a3,f4,d4]] [[e4,db5,a4]]>",
  C: "<[[f4,d5,bb4]] [[g4,e5,c5]] [[a3,f4,d4]] [[c4,a4,f4]]>",
  H: 'C',
  T: 'I',
  G: 'B',
  F: 'C',
  X: 'C',
})).s("ot_pad").gain(level(0.1754)).pan(0.573).orbit(BUS.clean).postgain(1)

pizzicato: note(part({
  C2: `<
    [d4@2 ~ g4 ~ ~ ~ g4, ~ f4 a4@2]
    [f4 d4 ~ e4, ~ e4 ~ ~ c4@2 ~ ~]
    [f4@2 d4 a3, ~ ~ ~ e4 ~ c4 ~ c4]
    [d4@2 ~ f4 ~ ~ db4@2, ~ e4 e4 ~]
  >`,
  F: 'C2',
})).s("ot_pizzicato").gain(level(0.8344, {F: 0.85})).pan(0.621).orbit(BUS.clean).postgain(1)

rhodes: note(part({
  D2: `<
    [a3@2 ~ e4 ~ ~ e4 ~, ~ ~ d4 ~ f4@2 ~ d4]
    [c4 ~ a3 f3, ~ ~ bb3@2 ~ g3 ~ ~]
    [f3 ~ ~ c4 ~ ~ f4 ~, ~ a3@2 ~ d4@2 ~ g4]
    [e4@3 ~ a3@2 ~ a3, ~ ~ ~ c4 ~ ~ g3 ~]
  >`,
  C2: `<
    [d5@2 ~ g5 ~ ~ ~ g5, ~ f5 a5@2]
    [f5 d5 ~ e5, ~ e5 ~ ~ c5@2 ~ ~]
    [f5@2 d5 a4, ~ ~ ~ e5 ~ c5 ~ c5]
    [d5@2 ~ f5 ~ ~ db5@2, ~ e5 e5 ~]
  >`,
  F: 'C2',
})).s("ot_rhodes").gain(level(0.4384, {C2: 1.65, F: 1.4})).pan(0.448).orbit(BUS.clean).postgain(1)

flute: note(part({
  F: `<
    [d5@2 ~ g5 ~ ~ ~ g5, ~ f5 a5@2]
    [f5 d5 ~ e5, ~ e5 ~ ~ c5@2 ~ ~]
    [f5@2 d5 a4, ~ ~ ~ e5 ~ c5 ~ c5]
    [d5@2 ~ f5 ~ ~ db5@2, ~ e5 e5 ~]
  >`,
})).s("ot_flute").gain(level(0.5134)).pan(0.621).orbit(BUS.clean).postgain(1)

riff: note(part({
  I: `<
    [d1@6 d1@2 d1@5 d1@3]
    [bb1@6 bb1@2 bb1@5 bb1@3]
    [f1@6 f1@2 f1@5 f1@3]
    [c2@3 c2@3 c2 c2@2 c2@2 c2@3 c2 c2]
  >`,
  A: `<
    [d1@3 d1 d1@2 d1@2 d1@3 d1@3 d1@2]
    [bb1 bb1@3 bb1@3 bb1 bb1@2 bb1@3 bb1@2 bb1]
    [f1@2 f1@2 f1@3 f1 f1@3 f1@2 f1@3]
    [c2@3 c2@3 c2 c2@2 c2@2 c2@3 c2 c2]
  >`,
  V: 'A',
  B: `<
    [g1 g1@3 g1@3 g1 g1@2 g1@3 g1@2 g1]
    [bb1@2 bb1@2 bb1@3 bb1 bb1@3 bb1@2 bb1@3]
    [d1@3 d1@3 d1 d1@2 d1@2 d1@3 d1 d1]
    [a1@3 a1 a1@2 a1@2 a1@3 a1@3 a1@2]
  >`,
  C: `<
    [bb1@6 bb1@2 bb1@3 bb1 bb1@2 bb1@2]
    [c2@3 c2@3 c2 c2 c2@4 c2@2 c2@2]
    [d1@3 d1@3 d1@2 d1@3 d1@3 d1@2]
    [f1@2 f1 f1 f1@2 f1@2 f1@3 f1@3 f1 f1]
  >`,
  H: `<
    [bb1@3 bb1 bb1@2 bb1@2 bb1@3 bb1@3 bb1@2]
    [c2 c2@3 c2@3 c2 c2@2 c2@3 c2@2 c2]
    [d1@2 d1@2 d1@3 d1 d1@3 d1@2 d1@3]
    [f1@3 f1@3 f1 f1@2 f1@2 f1@3 f1 f1]
  >`,
  T: `<
    [d1 d1 d1 a1 d1 d1 d1 a1]
    [bb1 bb1 bb1 f2 bb1 bb1 bb1 f2]
    [f1 f1 f1 c2 f1 f1 f1 c2]
    [c2 c2 c2 gb2 c2 c2 c2 gb2]
  >`,
  G: "<g1*2 bb1*2 d1*2 a1*2>",
  W: `<
    [g1@3 g1@2 g1@3]
    [bb1@3 bb1@3 bb1@2 bb1@3 bb1@3 bb1@2]
    [d1 d1@3 d1 d1@3 d1 d1@2 d1 d1@2 d1 d1]
    a1
  >`,
  F: 'C',
  X: 'C',
})).s("ot_palm").withHap(mute(1.67)).gain(level(1.273, {G: 0.2, T: 1.1})).velocity("[1.15 1 1 1]*4").layer((x) => x.n(irand(3)).pan(0.144), (x) => x.n(irand(3).add(1).mod(3)).pan(0.856).nudge(.003)).layer((x) => x.orbit(BUS.guitar), (x) => x.orbit(BUS.pulse).mul(gain(0.278))).postgain(1)

ring: note(part({
  C: "<bb1 [~ c2] d1 [~ f1]>",
  G: "<g1 bb1 d1 a1>",
  W: "<g1 bb1 ~ a1>",
  D: "<d1 ~!3>",
  D2: "~",
  F: 'C',
  X: 'C',
})).s("ot_ring").withHap(mute(7)).gain(level(1.245, {D: 1.25, G: 0.25})).layer((x) => x.n(irand(3)).pan(0.136), (x) => x.n(irand(3).add(1).mod(3)).pan(0.864).nudge(.003)).orbit(BUS.guitar).postgain(1)

edge: note(part({
  I: `<
    [~ d1 ~@7 d1 ~@4 d1 ~]
    [~ bb1 ~@7 bb1 ~@4 bb1 ~]
    [~ f1 ~@7 f1 ~@4 f1 ~]
    [~ c2 ~@2 c2 ~@7 c2 ~@3]
  >`,
  A: `<
    [~ d1 ~@7 d1 ~@2 d1 ~@3]
    [~@2 bb1 ~@2 bb1 ~@5 bb1 ~@4]
    [~@5 f1 ~@3 f1 ~@4 f1 ~]
    [~ c2 ~@2 c2 ~@7 c2 ~@3]
  >`,
  V: 'A',
  B: `<
    [gb2 ~ g1 ~ gb2 g1 ~@2 gb2 ~ gb2 g1 ~@4]
    [gb2 ~ gb2 ~ gb2 bb1 ~@2 gb2 bb1 ~@4 bb1 ~]
    [d2 d1 ~@2 d1 ~ d2 ~@5 d1 ~ d2 ~]
    [gb2 a1 ~@2 gb2 ~ gb2 ~ gb2 a1 ~@2 a1 ~ gb2 ~]
  >`,
  C: "<[~@9 bb1 ~@6] [~ c2 ~@2 c2 ~@11] [~@4 d1 ~@4 d1 ~@2 d1 ~@3] [~ ~ ~ f1]>",
  H: `<
    [gb2 bb1 ~@2 gb2 ~ gb2 ~ gb2 bb1 ~@2 bb1 ~ gb2 ~]
    [gb2 ~ c2 ~ gb2 c2 ~@2 gb2 ~ gb2 c2 ~@4]
    [d2 ~ d2 ~ d2 d1 ~@2 d2 d1 ~@4 d1 ~]
    [f2 f1 ~@2 f1 ~ f2 ~@5 f1 ~ f2 ~]
  >`,
  T: "<[d2 d2 d2 gb2 d2 d2 d2 gb2] gb2*8 [f2 f2 f2 gb2 f2 f2 f2 gb2] gb2*8>",
  D: "<d1 ~!3>",
  D2: "~",
  F: `<
    [gb2 ~@5 gb2 ~ gb2 bb1 ~@2 gb2 ~ gb2 ~]
    [gb2 c2 ~@2 c2 ~ gb2 ~ gb2 ~@3 gb2 ~ gb2 ~]
    [d2 ~@3 d1 ~ d2 ~ d2 d1 ~@2 d1 ~ d2 ~]
    [f2 f2 f2 f2 f2 ~ f1 f2]
  >`,
  X: 'F',
})).s("ot_palm").gain(level(0.8061, {A: 1.3, C: 1.3, D: 1.6, I: 1.3, V: 1.3})).velocity("[1 1 1 1 1 1.15 1 1 1 1 1 1.15 1 1 1 1]").layer((x) => x.n(irand(3)).pan(0.136), (x) => x.n(irand(3).add(1).mod(3)).pan(0.864).nudge(.003)).orbit(BUS.edge).postgain(1)

chug: note(part({
  D: "<[d1@2 ~ d1 ~@6 d1@2 ~@4]!3 [d1@2 ~ d1 ~@6 d1@2 d1 ~@3]>",
  D2: "<[d1@2 ~ d1 ~@6 d1@2 ~@4]!3 [d1@2 ~ d1 ~@6 d1 ~@5]>",
})).s("ot_dead").gain(level(1.669)).layer((x) => x.n(irand(6)).pan(0.158), (x) => x.n(irand(6).add(2).mod(6)).pan(0.842).nudge(.003)).layer((x) => x.orbit(BUS.guitar), (x) => x.orbit(BUS.pulse).mul(gain(0.415)), (x) => x.orbit(BUS.edge).mul(gain(0.78))).postgain(1)

chugHold: note(part({
  D: "<[~ ~ d1@2 ~ ~ ~ d1] [~@4 d1@3 ~@6 eb1@3] [~ ~ d1@2 ~ ~ ~ d1] [~ ~ d1@2 ~ ~ ~ eb1]>",
  D2: "<[~ ~ d1@2 ~ ~ ~ d1] [~@4 d1@3 ~@6 eb1@3] [~ ~ d1@2 ~ ~ ~ d1] [~ d1 ~ d1]>",
})).s("ot_held").gain(level(1.725)).layer((x) => x.n(irand(6)).pan(0.151), (x) => x.n(irand(6).add(2).mod(6)).pan(0.849).nudge(.003)).layer((x) => x.orbit(BUS.guitar), (x) => x.orbit(BUS.pulse).mul(gain(0.393)), (x) => x.orbit(BUS.edge).mul(gain(0.803))).postgain(1)

bass: note(part({
  I: `<
    [d1@6 d1@2 d1@5 d1@3]
    [bb1@6 bb1@2 bb1@5 bb1@3]
    [f1@6 f1@2 f1@5 f1@3]
    [c2@3 c2@3 c2 c2@2 c2@2 c2@3 c2 c2]
  >`,
  A: `<
    [d1@3 d1 d1@2 d1@2 d1@3 d1@3 d1@2]
    [bb1 bb1@3 bb1@3 bb1 bb1@2 bb1@3 bb1@2 bb1]
    [f1@2 f1@2 f1@3 f1 f1@3 f1@2 f1@3]
    [c2@3 c2@3 c2 c2@2 c2@2 c2@3 c2 c2]
  >`,
  V: 'A',
  B: `<
    [g1 g1@3 g1@3 g1 g1@2 g1@3 g1@2 g1]
    [bb1@2 bb1@2 bb1@3 bb1 bb1@3 bb1@2 bb1@3]
    [d1@3 d1@3 d1 d1@2 d1@2 d1@3 d1 d1]
    [a1@3 a1 a1@2 a1@2 a1@3 a1@3 a1@2]
  >`,
  C: `<
    [bb1@6 bb1@2 bb1@3 bb1 bb1@2 bb1@2]
    [c2@3 c2@3 c2 c2 c2@4 c2@2 c2@2]
    [d1@3 d1@3 d1@2 d1@3 d1@3 d1@2]
    [f1@2 f1 f1 f1@2 f1@2 f1@3 f1@3 f1 f1]
  >`,
  H: `<
    [bb1@3 bb1 bb1@2 bb1@2 bb1@3 bb1@3 bb1@2]
    [c2 c2@3 c2@3 c2 c2@2 c2@3 c2@2 c2]
    [d1@2 d1@2 d1@3 d1 d1@3 d1@2 d1@3]
    [f1@3 f1@3 f1 f1@2 f1@2 f1@3 f1 f1]
  >`,
  T: `<
    [d1 d1 d1 a1 d1 d1 d1 a1]
    [bb1 bb1 bb1 f2 bb1 bb1 bb1 f2]
    [f1 f1 f1 c2 f1 f1 f1 c2]
    [c2 c2 c2 g2 c2 c2 c2 g2]
  >`,
  G: "<g1*2 bb1*2 d1*2 a1*2>",
  W: `<
    [g1@3 g1@2 g1@3]
    [bb1@3 bb1@3 bb1@2 bb1@3 bb1@3 bb1@2]
    [d1 d1@3 d1 d1@3 d1 d1@2 d1 d1@2 d1 d1]
    a1
  >`,
  D: `<
    [d1@2 ~ d1 d1@4 ~@2 d1@2 ~@2 d1@2]
    [d1@2 ~ d1 d1@3 ~@3 d1@2 ~ eb1@3]
    [d1@2 ~ d1 d1@4 ~@2 d1@2 ~@2 d1@2]
    [d1@2 ~ d1 d1@3 ~@3 d1@2 d1 ~ eb1@2]
  >`,
  D2: `<
    [d1@2 ~ d1 d1@4 ~@2 d1@2 ~@2 d1@2]
    [d1@2 ~ d1 d1@3 ~@3 d1@2 ~ eb1@3]
    [d1@2 ~ d1 d1@4 ~@2 d1@2 ~@2 d1@2]
    [d1@2 ~ d1 d1@3 ~@3 d1 ~ d1@3 ~]
  >`,
  F: 'C',
  X: 'C',
})).s("ot_bass").gain(level(0.9, {D: 1.35, G: 0.3, T: 1.1})).velocity("[1.15 1 1 1]*4").layer((x) => x.orbit(BUS.bass), (x) => x.orbit(BUS.pulse).mul(gain(0.596))).postgain(1)

drums: s(part({
  I: `<
    [ot_kick ~ ~ ot_kick [ot_snare,ot_kick] ~ ~ ~]
    [ot_kick ~ ~ ot_kick [ot_kick,ot_snare] ~ ~ ~]
    [ot_kick ~@5 ot_kick ~ [ot_snare,ot_kick] ~@4 ot_kick ~@2]
    [ot_kick ~@2 ot_kick ~@2 ot_kick ot_kick ot_snare ot_kick ~ ot_kick ot_snare ot_tomhi [ot_kick,ot_tommid] [ot_kick,ot_tomlow]]
  >`,
  A: `<
    [ot_kick ot_kick ot_kick ot_kick [ot_kick,ot_snare] ~ ot_kick ~ ot_kick ot_kick ot_kick ot_kick ot_snare ~ ot_kick ~]
    [ot_kick ot_kick ~@2 [ot_kick,ot_snare] ~@2 ot_kick ot_kick ~ ot_kick ~ ot_snare ot_kick ~ ot_kick]
    [ot_kick ot_kick ot_kick ot_kick [ot_snare,ot_kick] ~@2 ot_kick ot_kick ot_kick ot_kick ot_kick ot_snare ot_kick ~@2]
    [ot_kick ~@2 ot_kick ot_snare ~ ot_kick ot_kick ~ ot_kick ~ ot_kick ot_snare ot_tomhi [ot_tommid,ot_kick] [ot_tomlow,ot_kick]]
  >`,
  V: `<
    [ot_kick ot_kick ot_kick ot_kick [ot_kick,ot_snare] ~ ot_kick ~ ot_kick ot_kick ot_kick ot_kick ot_snare ~ ot_kick ~]
    [ot_kick ot_kick ~@2 [ot_kick,ot_snare] ~@2 ot_kick ot_kick ~ ot_kick ~ ot_snare ot_kick ~ ot_kick]
    [ot_kick ot_kick ot_kick ot_kick [ot_kick,ot_snare] ~@2 ot_kick ot_kick ot_kick ot_kick ot_kick ot_snare ot_kick ~@2]
    [ot_kick ~@2 ot_kick ot_snare ~ ot_kick ot_kick ~ ot_kick ~ ot_kick ot_snare ot_tomhi [ot_tommid,ot_kick] [ot_kick,ot_tomlow]]
  >`,
  B: `<
    [ot_kick ot_kick ot_kick ot_kick [ot_kick,ot_snare] ot_kick ot_kick ot_kick ot_kick ot_kick ot_kick ot_kick [ot_kick,ot_snare] ot_kick ot_kick ot_kick]
    [ot_kick [ot_kick,ot_snare] ot_kick [ot_snare,ot_kick] ot_kick [ot_kick,ot_snare] ot_kick [ot_snare,ot_kick] ot_kick [ot_snare,ot_kick] ot_kick [ot_kick,ot_snare] ot_kick [ot_snare,ot_kick] ot_kick [ot_snare,ot_kick]]
    [ot_kick ot_kick ot_kick ot_kick [ot_kick,ot_snare] ot_kick ot_kick ot_kick ot_kick ot_kick ot_kick ot_kick [ot_kick,ot_snare] ot_kick ot_kick ot_kick]
    [ot_kick [ot_snare,ot_kick] ot_kick [ot_snare,ot_kick] ot_kick [ot_kick,ot_snare] ot_kick [ot_snare,ot_kick] ot_kick [ot_snare,ot_kick] ot_kick [ot_snare,ot_kick] [ot_kick,ot_snare] [ot_kick,ot_tomhi,ot_snare] [ot_tommid,ot_kick] [ot_snare,ot_kick,ot_tomlow]]
  >`,
  C: `<
    [ot_kick ot_kick ot_kick ot_kick ot_snare ~ ot_kick ~ ot_kick ot_kick ot_kick ot_kick [ot_kick,ot_snare] ~ ot_kick ~]
    [ot_kick ~@2 ot_kick ot_snare ~ ot_kick ot_kick ot_kick ~@3 [ot_kick,ot_snare] ~ ot_kick ~]
    [ot_kick ot_kick ot_kick ot_kick ot_snare ~ ot_kick ~ ot_kick ot_kick ot_kick ot_kick ot_snare ~ ot_kick ~]
    [ot_kick ~ ot_kick ot_kick [ot_kick,ot_snare] ~ ot_kick ~ ot_kick ~@2 ot_kick ot_snare ot_tomhi [ot_kick,ot_tommid] [ot_tomlow,ot_kick]]
  >`,
  H: `<
    [ot_kick ot_kick ot_kick ot_kick [ot_kick,ot_snare] ~ ot_kick ~ ot_kick ot_kick ot_kick ot_kick ot_snare ~ ot_kick ~]
    [ot_kick ot_kick ~@2 [ot_kick,ot_snare] ~@2 ot_kick ot_kick ~ ot_kick ~ ot_snare ot_kick ~ ot_kick]
    [ot_kick ot_kick ot_kick ot_kick [ot_kick,ot_snare] ~@2 ot_kick ot_kick ot_kick ot_kick ot_kick ot_snare ot_kick ~@2]
    [ot_kick ~@2 ot_kick ot_snare ~ ot_kick ot_kick ~ ot_kick ~ ot_kick ot_snare ot_tomhi [ot_tommid,ot_kick] [ot_tomlow,ot_kick]]
  >`,
  T: `<
    [ot_kick [ot_snare,ot_kick] ot_kick [ot_snare,ot_kick] ot_kick [ot_kick,ot_snare] ot_kick [ot_kick,ot_snare] ot_kick [ot_kick,ot_snare] ot_kick [ot_kick,ot_snare] ot_kick [ot_snare,ot_kick] ot_kick [ot_snare,ot_kick]]
    [ot_kick [ot_snare,ot_kick] ot_kick [ot_kick,ot_snare] ot_kick [ot_snare,ot_kick] ot_kick [ot_kick,ot_snare] ot_kick [ot_snare,ot_kick] ot_kick [ot_snare,ot_kick] ot_kick [ot_kick,ot_snare] ot_kick [ot_kick,ot_snare]]
    [ot_kick [ot_kick,ot_snare] ot_kick [ot_snare,ot_kick] ot_kick [ot_snare,ot_kick] ot_kick [ot_kick,ot_snare] ot_kick [ot_snare,ot_kick] ot_kick [ot_snare,ot_kick] ot_kick [ot_snare,ot_kick] ot_kick [ot_snare,ot_kick]]
    [ot_kick [ot_kick,ot_snare] ot_kick [ot_snare,ot_kick] ot_kick [ot_snare,ot_kick] ot_kick [ot_snare,ot_kick] ot_kick [ot_snare,ot_kick] ot_kick [ot_kick,ot_snare] [ot_kick,ot_snare] [ot_kick,ot_tomhi,ot_snare] [ot_tommid,ot_kick] [ot_snare,ot_tomlow,ot_kick]]
  >`,
  G: "<~!3 [ot_kick ~@7 [ot_snare,ot_kick] ~@3 ot_snare ot_tomhi ot_tommid ot_tomlow]>",
  A2: `<
    [ot_kick ot_kick ot_kick ot_kick [ot_snare,ot_kick] ~ ot_kick ~ ot_kick ot_kick ot_kick ot_kick ot_snare ~ ot_kick ~]
    [ot_kick ot_kick ~@2 [ot_snare,ot_kick] ~@2 ot_kick ot_kick ~ ot_kick ~ ot_snare ot_kick ~ ot_kick]
    [ot_kick ot_kick ot_kick ot_kick [ot_kick,ot_snare] ~@2 ot_kick ot_kick ot_kick ot_kick ot_kick ot_snare ot_kick ~@2]
    [ot_kick ~@2 ot_kick ot_snare ~ ot_kick ot_kick ~ ot_kick ~ ot_kick ot_snare ot_tomhi [ot_kick,ot_tommid] [ot_tomlow,ot_kick]]
  >`,
  W: `<
    [ot_kick ~ ~ ot_kick ot_snare ot_kick ~ ~]
    [ot_kick ~@2 ot_kick ~@2 ot_kick ~ [ot_kick,ot_snare] ~@2 ot_kick ~@2 ot_kick ~]
    [[ot_snare,ot_kick] [ot_snare,ot_kick] ot_snare ot_snare [ot_snare,ot_kick] [ot_kick,ot_snare] ot_snare ot_snare [ot_kick,ot_snare] [ot_snare,ot_kick] ot_snare [ot_snare,ot_kick] [ot_snare,ot_kick] ot_snare [ot_kick,ot_snare] [ot_kick,ot_snare]]
    ot_kick
  >`,
  D: `<
    [ot_kick ~@2 ot_kick ot_kick ~@3 [ot_rimsnare,ot_snare] ~ ot_kick ~@3 ot_kick ~]
    [ot_kick ~@2 ot_kick ot_kick ~ ot_rimsnare ~ [ot_rimsnare,ot_snare] ~ ot_kick ~@2 ot_kick ~@2]
    [ot_kick ~@2 ot_kick ot_kick ~@3 [ot_rimsnare,ot_snare] ~ ot_kick ~@3 ot_kick ~]
    [ot_kick ~@2 ot_kick ot_kick ~@3 [ot_rimsnare,ot_snare] ~ ot_kick ~ ot_kick ~ ot_kick ot_rimsnare]
  >`,
  D2: `<
    [ot_kick ~@2 ot_kick ot_kick ~@3 [ot_rimsnare,ot_snare] ~ ot_kick ~@3 ot_kick ~]
    [ot_kick ~@2 ot_kick ot_kick ~ ot_rimsnare ~ [ot_rimsnare,ot_snare] ~ ot_kick ~@2 ot_kick ~@2]
    [ot_kick ~@2 ot_kick ot_kick ~@3 [ot_rimsnare,ot_snare] ~ ot_kick ~@3 ot_kick ~]
    [ot_kick ~@2 ot_kick ot_kick ~@3 [ot_rimsnare,ot_snare] ~ ot_kick ~ ot_kick ~ ot_tommid ot_rimsnare]
  >`,
  C2: `<
    [ot_kick ot_kick ot_kick ot_kick ot_snare ~ ot_kick ~ ot_kick ot_kick ot_kick ot_kick [ot_snare,ot_kick] ~ ot_kick ~]
    [ot_kick ~@2 ot_kick ot_snare ~ ot_kick ot_kick ot_kick ~@3 [ot_kick,ot_snare] ~ ot_kick ~]
    [ot_kick ot_kick ot_kick ot_kick ot_snare ~ ot_kick ~ ot_kick ot_kick ot_kick ot_kick ot_snare ~ ot_kick ~]
    [ot_kick ~ ot_kick ot_kick [ot_snare,ot_kick] ~ ot_kick ~ ot_kick ~@2 ot_kick ot_snare ot_tomhi [ot_kick,ot_tommid] [ot_tomlow,ot_kick]]
  >`,
  B2: `<
    [ot_kick ot_kick ot_kick ot_kick [ot_kick,ot_snare] ot_kick ot_kick ot_kick ot_kick ot_kick ot_kick ot_kick [ot_kick,ot_snare] ot_kick ot_kick ot_kick]
    [ot_kick [ot_kick,ot_snare] ot_kick [ot_snare,ot_kick] ot_kick [ot_kick,ot_snare] ot_kick [ot_kick,ot_snare] ot_kick [ot_snare,ot_kick] ot_kick [ot_snare,ot_kick] ot_kick [ot_kick,ot_snare] ot_kick [ot_kick,ot_snare]]
    [ot_kick ot_kick ot_kick ot_kick [ot_kick,ot_snare] ot_kick ot_kick ot_kick ot_kick ot_kick ot_kick ot_kick [ot_snare,ot_kick] ot_kick ot_kick ot_kick]
    [ot_kick [ot_kick,ot_snare] ot_kick [ot_snare,ot_kick] ot_kick [ot_snare,ot_kick] ot_kick [ot_kick,ot_snare] ot_kick [ot_snare,ot_kick] ot_kick [ot_kick,ot_snare] [ot_kick,ot_snare] [ot_kick,ot_snare,ot_tomhi] [ot_tommid,ot_kick] [ot_kick,ot_tomlow,ot_snare]]
  >`,
  F: `<
    [ot_kick ot_kick ot_kick ot_kick [ot_kick,ot_snare] ot_kick ot_kick ot_kick ot_kick ot_kick ot_kick ot_kick [ot_snare,ot_kick] ot_kick ot_kick ot_kick]
    [ot_kick ot_kick ot_kick ot_kick [ot_snare,ot_kick] ot_kick ot_kick ot_kick ot_kick ot_kick ot_kick ot_kick [ot_kick,ot_snare] ot_kick ot_kick ot_kick]
    [ot_kick ot_kick ot_kick ot_kick [ot_kick,ot_snare] ot_kick ot_kick ot_kick ot_kick ot_kick ot_kick ot_kick [ot_kick,ot_snare] ot_kick ot_kick ot_kick]
    [ot_kick ot_kick ot_kick ot_kick [ot_kick,ot_snare] ot_kick ot_kick ot_kick ot_kick ot_kick ot_kick ot_kick [ot_snare,ot_kick] [ot_kick,ot_tomhi] [ot_tommid,ot_kick] [ot_tomlow,ot_kick]]
  >`,
  X: `<
    [ot_kick ot_kick ot_kick ot_kick ot_snare ~ ot_kick ~ ot_kick ot_kick ot_kick ot_kick [ot_snare,ot_kick] ~ ot_kick ~]
    [ot_kick ~@2 ot_kick ot_snare ~ ot_kick ot_kick ot_kick ~@3 [ot_kick,ot_snare] ~ ot_kick ~]
    [ot_kick ot_kick ot_kick ot_kick ot_snare ~ ot_kick ~ ot_kick ot_kick ot_kick ot_kick ot_snare ~ ot_kick ~]
    [ot_kick ~ ot_kick ot_kick [ot_snare,ot_kick] ~ ot_kick ~ ot_kick ~@2 ot_kick ot_snare ot_tomhi [ot_kick,ot_tommid] [ot_kick,ot_tomlow]]
  >`,
})).gain(level(0.8351, {D: 1.3})).fmap(byDrum({ot_kick: 1, ot_rimsnare: 0.39, ot_snare: 1.12, ot_tomhi: 0.62, ot_tomlow: 0.88, ot_tommid: 0.75})).velocity("[1.25 1 1 1 1.1 0.9 1 1 1.2 1 1 1 1.1 1 1 1]").layer((x) => x.orbit(BUS.kit), (x) => x.orbit(BUS.pulse).mul(gain(0.193))).postgain(1)

cymbals: s(part({
  I: `<
    [[ot_hat,ot_crash] ot_hat ot_hat ot_halfhat ot_hat ot_hat ot_hat ot_halfhat]
    [ot_hat ot_hat ot_hat ot_halfhat ot_hat ot_hat ot_hat ot_halfhat]!2
    [ot_hat ot_hat ot_hat ot_halfhat ot_hat ot_hat ot_hat [ot_crash2,ot_halfhat]]
  >`,
  A: `<
    [[ot_ride,ot_crash] ot_ride ot_ride ot_halfhat ot_ride ot_ride ot_ride ot_halfhat]
    [ot_ride ot_ride ot_ride ot_halfhat ot_ride ot_ride ot_ride ot_halfhat]!2
    [ot_ride ot_ride ot_ride ot_halfhat ot_ride ot_ride ot_ride [ot_crash2,ot_halfhat]]
  >`,
  V: 'I',
  B: 'A',
  C: `<
    [[ot_ride,ot_crash] ot_ride ot_ride ot_halfhat ot_ride ot_ride ot_ride ot_halfhat]
    [ot_ride ot_ride ot_ride ot_halfhat ot_ride ot_ride ot_ride ot_halfhat]!2
    [ot_ride ot_ride ot_ride ot_halfhat ot_ride ot_ride ot_ride [ot_halfhat,ot_crash2]]
  >`,
  H: `<
    [[ot_crash,ot_ride] ot_ride ot_ride ot_halfhat ot_ride ot_ride ot_ride ot_halfhat]
    [ot_ride ot_ride ot_ride ot_halfhat ot_ride ot_ride ot_ride ot_halfhat]!2
    [ot_ride ot_ride ot_ride ot_halfhat ot_ride ot_ride ot_ride [ot_crash2,ot_halfhat]]
  >`,
  T: 'A',
  G: "<ot_bell!3 [ot_ride ot_ride ot_ride ot_halfhat ot_ride ot_ride ot_ride [ot_halfhat,ot_crash2]]>",
  A2: `<
    [[ot_crash,ot_ride] ot_ride ot_ride ot_halfhat ot_ride ot_ride ot_ride ot_halfhat]
    [ot_ride ot_ride ot_ride ot_halfhat ot_ride ot_ride ot_ride ot_halfhat]!2
    [ot_ride ot_ride ot_ride ot_halfhat ot_ride ot_ride ot_ride [ot_halfhat,ot_crash2]]
  >`,
  W: `<
    [[ot_crash,ot_hat] ot_hat ot_hat ot_halfhat ot_hat ot_hat ot_hat ot_halfhat]
    [ot_hat ot_hat ot_hat ot_halfhat ot_hat ot_hat ot_hat ot_halfhat]
    ~
    [~ ~ ~ ot_bell]
  >`,
  D: "<[[ot_china,ot_ride] ot_ride ot_halfhat ot_ride] [ot_ride ot_ride ot_halfhat ot_ride]!3>",
  C2: `<
    [~ ot_ride ot_ride ot_halfhat ot_ride ot_ride ot_ride ot_halfhat]
    [ot_ride ot_ride ot_ride ot_halfhat ot_ride ot_ride ot_ride ot_halfhat]!2
    [ot_ride ot_ride ot_ride ot_halfhat ot_ride ot_ride ot_ride [ot_crash2,ot_halfhat]]
  >`,
  F: 'H',
  X: 'A2',
})).gain(level(0.246, {D: 1.1})).fmap(byDrum({ot_bell: 1.63, ot_china: 1.96, ot_crash: 1.35, ot_crash2: 0.97, ot_halfhat: 0.66, ot_hat: 1, ot_ride: 1})).velocity("[1.1 1 0.7 1 1.1 1 1.1 1 1.15 1 0.7 1 1.1 1 1 1]").pan(0.376).orbit(BUS.cym).postgain(1)

blast: s(part({
  I: `<
    [ot_crash2 ot_halfhat ot_halfhat ot_halfhat]!2
    [ot_crash2 ot_kick ot_kick ot_kick [ot_halfhat,ot_kick] ot_kick ~ ot_kick ot_halfhat ot_kick ot_kick ot_kick [ot_halfhat,ot_kick] ~ ot_kick ot_kick]
    [ot_crash2 ot_kick ot_kick ~ [ot_kick,ot_halfhat] ot_kick ~@2 [ot_halfhat,ot_kick] ~ ot_kick ~ [ot_halfhat,ot_kick] ot_kick ~@2]
  >`,
  A: `<
    [ot_crash2 ~@3 ot_halfhat ot_kick ~ ot_kick ot_halfhat ~@3 [ot_kick,ot_halfhat] ot_kick ~ ot_kick]
    [ot_crash2 ~ ot_kick ot_kick ot_halfhat ot_kick ot_kick ~ ot_halfhat ot_kick ~ ot_kick [ot_kick,ot_halfhat] ~ ot_kick ~]
    [ot_crash2 ~ ot_snare ~ ot_halfhat ot_kick [ot_kick,ot_snare] ~ ot_halfhat ~ ot_snare ~ [ot_kick,ot_halfhat] ~ [ot_snare,ot_kick] ot_kick]
    [ot_crash2 ot_kick ot_kick ~ [ot_halfhat,ot_kick] ot_kick ~@2 [ot_kick,ot_halfhat] ~ ot_kick ~ [ot_kick,ot_halfhat] ot_kick ~@2]
  >`,
  V: `<
    [ot_crash2 ~@3 ot_halfhat ot_kick ~ ot_kick ot_halfhat ~@3 [ot_halfhat,ot_kick] ot_kick ~ ot_kick]
    [ot_crash2 ~ ot_kick ot_kick ot_halfhat ot_kick ot_kick ~ ot_halfhat ot_kick ~ ot_kick [ot_halfhat,ot_kick] ~ ot_kick ~]
    [ot_crash2 ~ ot_snare ~ ot_halfhat ot_kick [ot_kick,ot_snare] ~ ot_halfhat ~ ot_snare ~ [ot_kick,ot_halfhat] ~ [ot_snare,ot_kick] ot_kick]
    [ot_crash2 ot_kick ot_kick ~ [ot_halfhat,ot_kick] ot_kick ~@2 [ot_kick,ot_halfhat] ~ ot_kick ~ [ot_kick,ot_halfhat] ot_kick ~@2]
  >`,
  B: "ot_crash2 ot_halfhat ot_halfhat ot_halfhat",
  C: `<
    [ot_crash2 ~@3 [ot_halfhat,ot_kick] ot_kick ~ ot_kick ot_halfhat ~@3 ot_halfhat ot_kick ~ ot_kick]
    [ot_crash2 ot_kick ot_kick ~ [ot_halfhat,ot_kick] ot_kick ~@2 ot_halfhat ot_kick ot_kick ot_kick ot_halfhat ot_kick ~ ot_kick]
    [ot_crash2 ~ ot_snare ~ [ot_kick,ot_halfhat] ot_kick ot_snare ot_kick ot_halfhat ~ ot_snare ~ [ot_halfhat,ot_kick] ot_kick ot_snare ot_kick]
    [ot_crash2 ot_kick ~@2 ot_halfhat ot_kick ~ ot_kick ot_halfhat ot_kick ot_kick ~ [ot_halfhat,ot_kick] ot_kick ~@2]
  >`,
  H: `<
    [ot_crash2 ~ ot_snare ~ ot_halfhat ot_kick ot_snare ot_kick ot_halfhat ~ ot_snare ~ [ot_halfhat,ot_kick] ot_kick ot_snare ot_kick]
    [ot_crash2 ~ [ot_kick,ot_snare] ot_kick ot_halfhat ot_kick [ot_kick,ot_snare] ~ ot_halfhat ot_kick ot_snare ot_kick [ot_kick,ot_halfhat] ~ [ot_snare,ot_kick] ~]
    [ot_crash2 ~ ot_snare ~ ot_halfhat ot_kick [ot_snare,ot_kick] ~ ot_halfhat ~ ot_snare ~ [ot_kick,ot_halfhat] ~ [ot_snare,ot_kick] ot_kick]
    [ot_crash2 ot_kick [ot_snare,ot_kick] ~ [ot_kick,ot_halfhat] ot_kick ot_snare ~ [ot_kick,ot_halfhat] ~ [ot_kick,ot_snare] ~ [ot_kick,ot_halfhat] ot_kick ot_snare ~]
  >`,
  T: 'B',
  A2: `<
    [ot_crash2 ~@3 ot_halfhat ot_kick ~ ot_kick ot_halfhat ~@3 [ot_kick,ot_halfhat] ot_kick ~ ot_kick]
    [ot_crash2 ~ ot_kick ot_kick ot_halfhat ot_kick ot_kick ~ ot_halfhat ot_kick ~ ot_kick [ot_halfhat,ot_kick] ~ ot_kick ~]
    [ot_crash2 ~ ot_snare ~ ot_halfhat ot_kick [ot_snare,ot_kick] ~ ot_halfhat ~ ot_snare ~ [ot_kick,ot_halfhat] ~ [ot_snare,ot_kick] ot_kick]
    [ot_crash2 ot_kick ot_kick ~ [ot_kick,ot_halfhat] ot_kick ~@2 [ot_kick,ot_halfhat] ~ ot_kick ~ [ot_halfhat,ot_kick] ot_kick ~@2]
  >`,
  W: `<
    [ot_crash2 ot_kick ot_kick ot_kick [ot_kick,ot_halfhat] ot_kick ~ ot_kick [ot_halfhat,ot_kick] ot_kick ~ ot_kick [ot_halfhat,ot_kick] ot_kick ot_kick ot_kick]
    [ot_crash2 ot_kick ot_kick ~ [ot_kick,ot_halfhat] ot_kick ~ ot_kick ot_halfhat ot_kick ot_kick ~ [ot_halfhat,ot_kick] ot_kick ~ ot_kick]
    ~!2
  >`,
  D: "~ ot_hat ~ ot_hat ot_tomlow ot_hat ~ ot_hat",
  C2: `<
    [~@4 [ot_kick,ot_halfhat] ot_kick ~ ot_kick ot_halfhat ~@3 ot_halfhat ot_kick ~ ot_kick]
    [ot_crash2 ot_kick ot_kick ~ [ot_kick,ot_halfhat] ot_kick ~@2 ot_halfhat ot_kick ot_kick ot_kick ot_halfhat ot_kick ~ ot_kick]
    [ot_crash2 ~ ot_snare ~ [ot_kick,ot_halfhat] ot_kick ot_snare ot_kick ot_halfhat ~ ot_snare ~ [ot_kick,ot_halfhat] ot_kick ot_snare ot_kick]
    [ot_crash2 ot_kick ~@2 ot_halfhat ot_kick ~ ot_kick ot_halfhat ot_kick ot_kick ~ [ot_halfhat,ot_kick] ot_kick ~@2]
  >`,
  F: "ot_crash2 ot_snare ot_halfhat ot_snare ot_halfhat ot_snare ot_halfhat ot_snare",
  X: `<
    [ot_crash2 ~@3 [ot_kick,ot_halfhat] ot_kick ~ ot_kick ot_halfhat ~@3 ot_halfhat ot_kick ~ ot_kick]
    [ot_crash2 ot_kick ot_kick ~ [ot_halfhat,ot_kick] ot_kick ~@2 ot_halfhat ot_kick ot_kick ot_kick ot_halfhat ot_kick ~ ot_kick]
    [ot_crash2 ~ ot_snare ~ [ot_kick,ot_halfhat] ot_kick ot_snare ot_kick ot_halfhat ~ ot_snare ~ [ot_halfhat,ot_kick] ot_kick ot_snare ot_kick]
    [ot_crash2 ot_kick ~@2 ot_halfhat ot_kick ~ ot_kick ot_halfhat ot_kick ot_kick ~ [ot_kick,ot_halfhat] ot_kick ~@2]
  >`,
})).gain(level(1.153)).fmap(byDrum({ot_crash2: 0.15, ot_halfhat: 0.15, ot_hat: 0.12, ot_kick: 1, ot_snare: 0.85, ot_tomlow: 0.53})).pan(0.572).orbit(BUS.blast).postgain(1)

air: s(part({
  I: "<~!3 [~ ~ ~ ~ ~ swell168 ~ ~]>",
  A: "<subdrop ~!2 [~ ~ ~ ~ ~ swell168 ~ ~]>",
  V: 'I',
  B: 'I',
  C: 'A',
  H: 'A',
  T: 'I',
  G: 'I',
  W: 'I',
  F: 'A',
  X: 'I',
})).gain(level(1.438)).fmap(byDrum({subdrop: 1.98, swell168: 1})).pan(0.458).orbit(BUS.air).postgain(1)

screamFx: s(part({
  W: "<~!3 [~ ~ ~ chirp168]>",
})).gain(level(0.9057)).fmap(byDrum({chirp168: 1})).pan(0.532).orbit(BUS.scream).postgain(1)

scene: s('ot_scene').n(arrange(...FORM.map((name, i) => [4, pure(i)])))

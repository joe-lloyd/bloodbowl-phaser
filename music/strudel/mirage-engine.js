setcpm(156 / 4)
samples('./audio/strudel.json')
const PACK = 'project://folder/overtime/'
const overtime = await fetch(PACK + 'overtime.mjs')
  .then((res) => res.text())
  .then((code) => import(URL.createObjectURL(new Blob([code], {type: 'text/javascript'}))))
  .then((pack) => pack.register(globalThis, PACK))

const BPM = 156
const DOTTED_EIGHTH = 45 / BPM
const PLAY_LAYER = 'song'
const FORM = ['I', 'G', 'V', 'A', 'H', 'L', 'R', 'C', 'S', 'W', 'W2', 'W3', 'A2', 'H2', 'F', 'X']
const LAYER_OF = {A: 'drive', C: 'drive', F: 'final', G: 'menu', H: 'final', I: 'menu', L: 'drive', R: 'drive', S: 'menu', V: 'drive', W: 'drive', X: 'final'}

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
const midiOf = (value) => (typeof value === 'number' ? value : noteToMidi(value))
const bowing = (value) => ({...value, n: midiOf(value.note) <= 49 ? 2 : 0})

const BUS = {chip: 101, clean: 102, guest: 103, pulse: 104, guitar: 105, bass: 106, kit: 107, cym: 108, lead: 109, blast: 110, edge: 111, scream: 112, air: 113, feature: 114}
const SCENES = {menu: [1, 0, 0], drive: [0.83, 0.72, 0], final: [0.76, 0.82, 0.92]}
const BOOST = {}
await overtime.mix({
  bpm: BPM,
  buses: [
    {orbit: BUS.chip, kind: 'solo', scale: [0.659815, 0.280189], echo: 0.15, width: 1, weights: [0.45, 0.088, 0.08]},
    {orbit: BUS.scream, kind: 'solo', scale: [0.125303, 0.16147], echo: 0.15, width: 1, weights: [0, 0, 0.143]},
    {orbit: BUS.lead, kind: 'solo', scale: [0.423125, 0.279379], echo: 0.25, width: 1, weights: [0.23, 0.36, 0.076]},
    {orbit: BUS.guest, kind: 'solo', scale: [0.603163, 0.281475], echo: 0.15, width: 1, weights: [0.38665, 0.109725, 0.05225]},
    {orbit: BUS.clean, kind: 'solo', scale: [0.620455, 0.292363], echo: 0.25, width: 1, weights: [0.32, 0.058, 0]},
    {orbit: BUS.kit, kind: 'drums', scale: [0.518601, 0.261158], echo: 0, width: 1, weights: [0, 0.89, 0]},
    {orbit: BUS.blast, kind: 'drums', scale: [0.327724, 0.249177], echo: 0, width: 1, weights: [0, 0, 0.67]},
    {orbit: BUS.cym, kind: 'drums', scale: [0.151256, 0.223444], echo: 0, width: 1, weights: [0, 0.175, 0]},
    {orbit: BUS.guitar, kind: 'guitar', scale: [0.724345, 0.287031], echo: 0, width: 1, weights: [0.31, 1.08, 0.12]},
    {orbit: BUS.edge, kind: 'guitar', scale: [0.305362, 0.259161], echo: 0, width: 1, weights: [0, 0.057, 0.69]},
    {orbit: BUS.bass, kind: 'bass', scale: [0.632066, 0.261179], echo: 0, width: 1, weights: [0, 0.52, 0]},
    {orbit: BUS.pulse, kind: 'plain', scale: [0.540281, 0.272538], echo: 0, width: 1, weights: [0.88, 0, 0]},
    {orbit: BUS.air, kind: 'plain', scale: [0.133322, 0.163055], echo: 0, width: 1, weights: [0.062, 0.14, 0.037]},
  ],
  feature: {orbit: BUS.feature, weights: [0.144, 0.109, 0.045], space: false},
  layers: [0.464133, 0.491687, 0.475597],
  final: 0.782172,
  sections: FORM.map((name) => SCENES[layerOf(name)].map((gain, j) => gain * (BOOST[name]?.[j] ?? 1))),
})

chip: note(part({
  I: `<
    [c#5 d5 c#5 g#4@2 f#4 f4 f#4]
    [a4@2 g#4 f#4 f4 d4@2 f4]
    [g#4@2 c#5 b4 a4 g#4 f#4 f4]
    [d4 f4 f#4 f4 d4@2 c#4@2]
  >`,
  G: "<[~ ~ c#5 g#4] [~ ~ ~ d4] [~ ~ g#4 c#5] [~ ~ ~ ~ f#4@2 f4 d4]>",
  V: 'I',
  A: 'I',
  H: `<
    [f5@2 f#5 f5 d5 c#5@2 d5]
    [f#5 f5 d5@2 c#5 a4 g#4 f#4]
    [a4 b4 d5 c#5 a4@2 g#4 f#4]
    [f4@2 d4 f4 g#4 f#4 f4 d4]
  >`,
  L: 'H',
  R: 'H',
  C: 'H',
  S: "<[g#4@2 c#5@2 d5 c#5@3] [d5@3 a4 g#4 f#4@3] [g#4@2 f#4 f4@2 d4 f4@2] [f#4@2 f4 d4 c#4@4]>",
  W: `<
    [c#5 ~ ~ g#4 ~ g#4 ~ ~]
    [d5 ~@2 a4 ~@2 a4 ~@3 a4 ~ d5 ~ a4 ~]
    [c#5 ~@2 g#4 c#5 ~ g#4 ~@2 g#4 g#4 ~ c#5 ~ g#4 ~]
    [c#5 g#4 ~ g#4 c#5 ~ g#4 g#4 ~ g#4 g#4 g#4 ~@4]
  >`,
  F: 'H',
  X: 'H',
})).s("ot_chip").n(2).gain(level(1.414, {G: 0.4, H: 0.45, S: 0.4, V: 0.55, W: 0.5})).pan(0.456).orbit(BUS.chip).postgain(1)

chipEcho: note(part({
  I: "<[~@7 g#5 ~@8] [~ a5 ~@9 d5 ~@4] [~ g#5 ~@14] [~@9 d5 ~@3 c#5 ~@2]>",
  V: 'I',
  A: `<
    [~ c#6 ~@5 g#5 ~@5 f5 ~@2]
    [~ a5 ~@5 f#5 ~@3 d5 ~@4]
    [~ g#5 ~@5 b5 ~@5 f#5 ~@2]
    [~ d5 ~@5 f5 ~ d5 ~@3 c#5 ~@2]
  >`,
  H: "<[~ f6 ~@9 c#6 ~@4] [~@5 d6 ~@10] [~@9 a5 ~@6] [~ f5 ~@14]>",
  L: `<
    [~ f6 ~@5 f6 ~@3 c#6 ~@4]
    [~ f#6 ~@3 d6 ~@7 g#5 ~@2]
    [~ a5 ~@5 c#6 ~ a5 ~@3 g#5 ~@2]
    [~ f5 ~@5 f5 ~@5 f5 ~@2]
  >`,
  R: 'L',
  C: 'L',
  F: 'H',
  X: 'H',
})).s("ot_chip").n(2).gain(level(0.4525, {H: 0.45, V: 0.55})).pan(0.659).orbit(BUS.chip).postgain(1)

chipLow: note(part({
  L: "<[f4 f#4 d4 ~] [f#4 d4 c#4 g#3] [a3 d4 a3 g#3] [f3 d3 g#3 f3]>",
  R: 'L',
  C: 'L',
  F: 'L',
  X: 'L',
})).s("ot_chip").n(2).gain(level(0.6505)).pan(0.604).orbit(BUS.chip).postgain(1)

chipArp: note(part({
  F: `<
    [~ c#4 ~ g#4 ~ c#5 ~ g#4 ~ c#4 ~ c#5 ~ g#4 ~ c#4]
    [~ c#5 ~ f#5 ~ c#5 ~ f#4 ~ f#5 ~ c#5 ~ f#4 ~ f#4]
    [~ d5 ~ a4 ~ d4 ~ d5 ~ a4 ~ d4 ~ d4 ~ a4]
    [~ g#4 ~ c#4 ~ c#5 ~ g#4 ~ c#4 ~ c#4 ~ g#4 ~ c#5]
  >`,
})).s("ot_chip").n(2).gain(level(0.24)).orbit(BUS.chip).postgain(1)

lead: note(part({
  A: "<[~ ~ ~ ~ ~ f#5 f5 f#5] [~ ~ ~ ~ f5 d5@2 f5] [~ ~ ~ ~ a5 g#5 f#5 f5] [d5 f5 f#5 f5 d5@2 c#5@2]>",
  H: "<[f5@3 f#5 f5@2 d5@2] [c#5@4 a4@2 g#4 f#4] [a4@2 b4 d5 c#5@4] [f4@3 g#4 f#4@2 f4 d4]>",
  L: `<
    [f6@2 f#6 f6 d6 c#6@2 d6]
    [~ ~ d6@2 c#6 a5 g#5 f#5]
    [a5 b5 d6 c#6 a5@2 g#5 f#5]
    [~ ~ d5 f5 g#5 f#5 f5 d5]
  >`,
  R: 'L',
  C: 'L',
  F: `<
    [f6@6 f#7 f#6@2 f6@3 d7 d6@2 c#6@6 d6@3]
    [f#7 f#6@2 f6@3 d6@6 c#7 c#6@2 a5@3 g#6 g#5@2 f#5@3]
    [a6 a5@2 b5@3 d7 d6@2 c#6@3 a5@6 g#6 g#5@2 f#5@3]
    [f5@6 d6 d5@2 f5@3 g#6 g#5@2 f#5@3 f6 f5@2 d5@3]
  >`,
  X: `<
    [f6@2 f#6 f6 d6 c#6@2 d6]
    [f#6 f6 d6@2 c#6 a5 g#5 f#5]
    [a5 b5 d6 c#6 a5@2 g#5 f#5]
    [f5@2 d5 f5 g#5 f#5 f5 d5]
  >`,
})).s("ot_prism").glide(part({
  A: "<[~ ~ ~ ~ ~ 0 1 -1] [~ ~ ~ ~ 1 3@2 -3] [~ ~ ~ ~ -4 1 2 1] [3 -3 -1 1 3@2 1@2]>",
  H: "<[1@3 -1 1@2 3@2] [1@4 4@2 1 2] [-3@2 -2 -3 1@4] [8@3 -3 2@2 1 3]>",
  L: "<[-8@2 -1 1 3 1@2 -1] [~ ~ 0@2 1 4 1 2] [-3 -2 -3 1 4@2 1 2] [~ ~ 4 -3 -3 2 1 3]>",
  R: 'L',
  C: 'L',
  A2: "<[~ ~ ~ ~ ~ -4 1 -1] [~ ~ ~ ~ 1 3@2 -3] [~ ~ ~ ~ -4 1 2 1] [3 -3 -1 1 3@2 1@2]>",
  F: `<
    [-8@6 -8 8@2 1@3 -8 8@2 1@6 -1@3]
    [-8 8@2 1@3 3@6 -8 8@2 4@3 -8 8@2 2@3]
    [-8 8@2 -2@3 -8 8@2 1@3 4@6 -8 8@2 2@3]
    [1@6 -8 8@2 -3@3 -8 8@2 2@3 -8 8@2 3@3]
  >`,
  X: "<[-8@2 -1 1 3 1@2 -1] [-4 1 3@2 1 4 1 2] [-3 -2 -3 1 4@2 1 2] [1@2 3 -3 -3 2 1 3]>",
})).accent(part({
  A: "<[~ ~ ~ ~ ~ 0 1 0] [~ ~ ~ ~ 0 1@2 0] [~ ~ ~ ~ 0 0 1 0] [0 0 0 0 1@2 1@2]>",
  H: "<[0@3 0 0@2 0@2] [0@4 0@2 0 0] [0@2 0 0 0@4] [0@3 0 0@2 0 0]>",
  L: "<[1@2 0 0 0 1@2 0] [~ ~ 1@2 0 0 1 0] [0 0 0 0 1@2 1 0] [~ ~ 0 0 0 0 1 0]>",
  R: 'L',
  C: 'L',
  F: `<
    [1@6 0 0@2 0@3 0 0@2 1@6 0@3]
    [0 0@2 0@3 1@6 0 0@2 0@3 0 0@2 0@3]
    [0 0@2 0@3 0 0@2 0@3 1@6 0 0@2 0@3]
    [1@6 0 0@2 0@3 0 0@2 0@3 0 0@2 0@3]
  >`,
  X: "<[1@2 0 0 0 1@2 0] [0 0 1@2 0 0 1 0] [0 0 0 0 1@2 1 0] [1@2 0 0 0 0 1 0]>",
})).gain(level(1, {A: 0.8, H: 0.9, L: 0.1, R: 0.45})).orbit(BUS.lead).postgain(1)

scream: note(part({
  L: "<[f7 ~ ~ f7 ~ c#7 ~ ~] [~ ~ ~ ~ ~ a6 g#6 ~] [a6 ~ ~ c#7 ~ ~ g#6 ~] [~ ~ ~ f6 ~ f#6 f6 ~]>",
  R: 'L',
  C: 'L',
  F: "<[f7 ~ ~ f7 ~ c#7 ~ ~] [~ ~ ~ ~ ~ a6 ~ ~] [~ ~ ~ c#7 ~ ~ ~ ~] [f6 ~ ~ f6 ~ f#6 ~ ~]>",
})).s("ot_prism").glide(-7).accent(1).gain(level(1.188, {L: 0.1, R: 0.45})).pan(0.638).orbit(BUS.scream).postgain(1)

gurdy: note(part({
  I: "<~ [~ ~ ~ f#4@2 ~ ~ f4, ~ f4, ~ ~ ~ ~ ~ d4@3] ~ [~ ~ ~ f4@2 ~ c#4@2, ~ d4]>",
  G: `<
    [c#5@3 d5 c#5@2 g#4 ~]
    [a4@2 g#4 f#4@3 ~ d4]
    [f4@3 f#4 g#4@2 c#5 ~]
    [b4@2 a4 g#4 f#4@2 f4 d4]
  >`,
  V: `<
    [c#5, ~ ~ ~ d5@2 ~ ~ ~]
    [a4@3 f#4@4 ~, ~ g#4 ~ ~]
    [f4, ~ ~ ~ f#4@2 ~ ~ ~]
    [b4@3 g#4@2 ~ ~ ~, ~ a4 ~ ~]
  >`,
  A: 'I',
  H: "<[f4*2, ~ ~ ~ d4] [c#4, ~ a3] [a3 c#4] [f3 f#3]>",
  L: `<
    [f5@3 ~ d5@2 ~ d5, c#3@2 ~ c#3@2 ~ c#3@2, ~ ~ f#5@2 ~ c#5@3, ~ ~ ~ f5@2 ~ ~ ~]
    [c#3@2 ~ c#3@2 ~ c#3@2, f#5@2 ~ ~ c#5@2 ~ f#4, ~ f5@2 ~ ~ a4@2 ~, ~ d5@2 g#4]
    [c#3@2 ~ c#3@2 ~ c#3@2, a4@2 ~ c#5@2 ~ g#4@2, ~ b4@2 ~ a4@3 ~, ~ ~ d5@2 ~ ~ ~ f#4]
    [f4@3 ~ g#4@2 ~ d4, c#3@2 ~ c#3@2 ~ c#3@2, ~ ~ d4@2 ~ f#4@2 ~, ~ ~ ~ f4@2 ~ f4@2]
  >`,
  R: `<
    [f4@4 d4@2 ~ d5, f5 d5, c#3@2 ~ c#3@2 ~ c#3@2, ~ ~ f#4@2 ~ c#5@3, ~ f#5 ~ ~, ~ ~ ~ f5@2 ~ ~ ~]
    [[f#4,c#3]@2 ~ c#3@2 ~ [g#3,c#3]@2, f#5@2 ~ ~ c#4@2 ~ f#4, ~ f5@2 ~ c#5@2 ~ ~, ~ d4@2 g#4, ~ d5@2 ~, ~ ~ ~ ~ ~ a4@2 ~]
    [[a3,c#3]@2 ~ c#3@2 ~ [g#3,c#3]@2, a4@2 ~ c#5@2 ~ g#4@2, ~ b4@2 ~ a3@4, ~ ~ d4@2 ~ ~ ~ f#4, ~ d5 ~ ~, ~ a4]
    [f3@4 g#3@2 ~ d4, f4 g#4, c#3@2 ~ c#3@2 ~ [f3,c#3]@2, ~ ~ d3@2 ~ f#4@2 ~, ~ d4 ~ f4, ~ ~ ~ f4@2 ~ ~ ~]
  >`,
  C: `<
    [f4@4 d4@2 ~ d5, f5 d5, c#3@2 ~ c#3@2 ~ c#3@2, ~ ~ f#4@2 ~ c#5@3, ~ f#5 ~ ~, ~ ~ ~ f5@2 ~ ~ ~]
    [[f#4,c#3]@2 ~ c#3@2 ~ [g#3,c#3]@2, f#5@2 ~ ~ c#4@2 ~ f#4, ~ f5@2 ~ c#5@2 ~ ~, ~ d4@2 g#4, ~ d5@2 ~, ~ ~ ~ ~ ~ a4@2 ~]
    [[a3,c#3]@2 ~ c#3@2 ~ [g#3,c#3]@2, a4@2 ~ c#5@2 ~ g#4@2, ~ b4@2 ~ a3@4, ~ ~ d4@2 ~ ~ ~ f#4, ~ d5 ~ ~, ~ a4]
    [f3@4 g#3@2 ~ d4, f4 g#4, c#3@2 ~ c#3@2 ~ [f4,f3,c#3]@2, ~ ~ d3@2 ~ f#4@2 ~, ~ d4 ~ ~, ~ ~ ~ f4@2 ~ ~ ~]
  >`,
  S: `<
    [g#4@2 c#5@2 [d5 c#5] b4 c#5@2]
    [d5@3 a4 g#4 f#4@2 ~]
    [g#4@2 f#4 f4@2 [d4 c#4] d4 f4]
    [f#4@2 f4 d4 c#4@3 ~]
  >`,
  W: "<c#5 d5 c#5 [~ ~ ~ g#4]>",
  W2: "<[c#5@2 ~ g#4] [d5 a4] [c#5 g#4] [~ ~ ~ ~ ~ ~ f4 g#4]>",
  W3: "<[c#5@2 g#4 c#5] [d5@2 a4 d5] [c#5@2 f5 d5] [c#5@4 ~ ~ g#4 d4]>",
  F: `<
    [f5@3 ~ d5@2 ~ d5, ~ ~ f#5@2 ~ c#5@3, ~ ~ ~ f5@2 ~ ~ ~]
    [f#5@2 ~ ~ c#5@2 ~ f#4, ~ f5@2 ~ ~ a4@2 ~, ~ d5@2 g#4]
    [a4@2 ~ c#5@2 ~ g#4@2, ~ b4@2 ~ a4@3 ~, ~ ~ d5@2 ~ ~ ~ f#4]
    [f4@3 ~ g#4@2 ~ d4, ~ ~ d4@2 ~ f#4@2 ~, ~ ~ ~ f4@2 ~ f4@2]
  >`,
  X: "<[f5@2 f#5 f5 d5 c#5@2 ~] [f#5 f5 d5@2 c#5 a4 g#4 f#4] [a4 b4 d5 c#5 a4@2 g#4 f#4] [f4@2 d4 f4 g#4 f#4 f4 d4]>",
})).withValue(bowing).s("ot_gurdy").gain(level(0.8, {G: 1.55, H: 0.7, S: 1.55, V: 1.25, W: 1.4})).pan(0.467).orbit(BUS.guest).postgain(1)

drone: note(part({
  I: "c#3/4",
  G: "c#3/4",
  S: "c#3/4",
  W: "c#3/4",
  W2: "c#3/4",
  W3: "c#3/4",
})).s("ot_gurdy").n(1).gain(level(0.42, {W: 0.8, W2: 1, W3: 1.25})).pan(0.5).orbit(BUS.guest).postgain(1)

chien: note(part({
  W: "<[c#3 ~ c#3 ~] [c#3 ~ c#3 ~] [c#3 ~ c#3 ~] [c#3 c#3 c#3 c#3]>",
  W2: "<[c#3 c#3 c#3 c#3] [c#3 c#3 c#3 c#3] [c#3 c#3 c#3 c#3] [c#3*8]>",
  W3: "<c#3*8!3 [c#3*12@3 ~]>",
})).s("ot_gurdy").n(2).velocity("[1.15 0.76 0.88 0.74 1 0.75 0.9 0.74 1.12 0.78 0.86 0.75 1 0.8 0.95 0.76]").gain(level(0.5, {W2: 0.65, W3: 0.8})).pan(0.52).orbit(BUS.guest).postgain(1)

clean: note(part({
  I: `<
    [c#3 ~@2 g#3 ~@2 c#4 ~ f4 ~@2 g#3 ~@2 f4 ~]
    [d3 ~@2 a3 ~@2 d4 ~ f#4 ~@2 a3 ~@2 f#4 ~]
    [c#3 ~@2 g#3 ~@2 c#4 ~ f4 ~@2 g#3 ~@2 f4 ~]
    [b3 ~@2 f#4 ~@2 b4 ~ d#5 ~@2 f#4 ~@2 d#5 ~]
  >`,
  G: `<
    [c#3 ~@2 g#3 ~@2 c#4 ~@3 g#3 ~@3 c#4 ~]
    [d3 ~@2 a3 ~@2 d4 ~@3 a3 ~@3 d4 ~]
    [c#3 ~@2 g#3 ~@2 c#4 ~@3 g#3 ~@3 c#4 ~]
    [b3 ~@2 f#4 ~@2 b4 ~@3 f#4 ~@3 b4 ~]
  >`,
  V: 'I',
  A: 'I',
  H: `<
    [c#3 ~@2 g#3 ~@2 c#4 ~ f4 ~@2 g#3 ~@2 f4 ~]
    [f#3 ~@2 c#4 ~@2 f#4 ~ a4 ~@2 c#4 ~@2 a4 ~]
    [d3 ~@2 a3 ~@2 d4 ~ f#4 ~@2 a3 ~@2 f#4 ~]
    [c#3 ~@2 g#3 ~@2 c#4 ~ f4 ~@2 g#3 ~@2 f4 ~]
  >`,
  L: 'H',
  R: 'H',
  C: 'H',
  S: 'G',
  F: 'H',
  X: 'H',
})).s("ot_clean").n(irand(3)).gain(level(0.54, {G: 1.9, I: 2.75, S: 1.9})).velocity("[1.25 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1]").orbit(BUS.clean).postgain(1)

pad: note(part({
  I: "<[[g#3,f4,c#4]] [[a3,f#4,d4]] [[g#3,f4,c#4]] [[f#4,d#5,b4]]>",
  V: 'I',
  A: 'I',
  H: "<[[g#3,f4,c#4]] [[c#4,a4,f#4]] [[a3,f#4,d4]] [[g#3,f4,c#4]]>",
  L: 'H',
  R: 'H',
  C: 'H',
  F: 'H',
  X: 'H',
})).s("ot_pad").gain(level(0.1754)).pan(0.573).orbit(BUS.clean).postgain(1)

rhodes: note(part({
  R: `<
    [f4@2 ~ f4 ~ c#4@2 ~, ~ ~ f#4 ~ d4 ~ ~ d4]
    [f#4 ~ d4@2 ~ a3 ~ f#3, ~ f4 ~ ~ c#4 ~ g#3 ~]
    [a3 ~ d4 ~ a3@2 ~ f#3, ~ b3 ~ c#4 ~ ~ g#3 ~]
    [f3@2 ~ f3 ~ f#3 ~ d3, ~ d3 g#3 f3]
  >`,
  C: 'R',
  H2: 'R',
})).s("ot_rhodes").gain(level(1.018, {C: 0.8, H2: 0.7})).pan(0.621).orbit(BUS.clean).postgain(1)

flute: note(part({
  C: `<
    [f5@2 ~ f5 ~ c#5@2 ~, ~ ~ f#5 ~ d5 ~ ~ d5]
    [f#5 ~ d5@2 ~ a4 ~ f#4, ~ f5 ~ ~ c#5 ~ g#4 ~]
    [a4 ~ d5 ~ a4@2 ~ f#4, ~ b4 ~ c#5 ~ ~ g#4 ~]
    [f4@2 ~ f4 ~ f#4 ~ d4, ~ d4 g#4 f4]
  >`,
  H2: 'C',
})).s("ot_flute").gain(level(0.7255, {H2: 0.9})).pan(0.379).orbit(BUS.clean).postgain(1)

pizzicato: note(part({
  C: `<
    [f4@2 ~ f4 ~ c#4@2 ~, ~ ~ f#4 ~ d4 ~ ~ d4]
    [f#4 ~ d4@2 ~ a3 ~ f#3, ~ f4 ~ ~ c#4 ~ g#3 ~]
    [a3 ~ d4 ~ a3@2 ~ f#3, ~ b3 ~ c#4 ~ ~ g#3 ~]
    [f3@2 ~ f3 ~ f#3 ~ d3, ~ d3 g#3 f3]
  >`,
})).s("ot_pizzicato").gain(level(0.618)).pan(0.621).orbit(BUS.clean).postgain(1)

fretless: note(part({
  G: `<
    [c#1@5 ~@3 c#2@3 ~@2 g#1@2 ~]
    [~ ~ ~ d1@2 a1 ~ ~]
    [c#1@5 ~@6 g#1@2 ~ f1@2]
    [b1@2 ~ ~ ~ ~ b1 c2]
  >`,
  V: 'G',
  S: 'G',
  W: "<[~ ~ ~ c#1 ~ ~ ~ ~] [~ ~ ~ d1 ~ ~ ~ ~] [~ ~ ~ c#1 ~ ~ ~ ~]!2>",
})).s("ot_fretless_fret").glide(part({
  G: "<[0@5 ~@3 -2.25@3 ~@2 0@2 ~] [~ ~ ~ 0@2 -2.25 ~ ~] [0@5 ~@6 0@2 ~ 0@2] [0@2 ~ ~ ~ ~ 0 -2.25]>",
  V: 'G',
  S: 'G',
  W: "~ ~ ~ 0 ~ ~ ~ ~",
})).gain(level(1.1, {W: 0.85})).velocity("[1 1 1 1 1 1 1.1 1 0.9 1 0.9 1 1 1 1 1]").orbit(BUS.feature).postgain(1)

slap: note(part({
  G: "<[~ ~ ~ g#1 ~ ~ ~ ~] [d1@2 ~ ~ ~ ~ ~ d1] [~ ~ ~ g#1 ~ ~ ~ ~] [~ ~ ~ b1 ~ ~ ~ ~]>",
  V: 'G',
  S: 'G',
  W: "<[c#1@3 ~@6 g#1@2 ~@5] [d1@3 ~@6 a1@2 ~@5] [c#1@3 ~@6 g#1@2 ~@5]!2>",
})).s("ot_slap_fret").gain(level(0.845, {G: 1.15, S: 1.15, V: 1.15})).orbit(BUS.feature).postgain(1)

pop: note(part({
  G: "<~ [~ d2 ~ ~] [~ c#2] [~ f#2]>",
  V: 'G',
  S: 'G',
  W: "<[~@4 c#2 ~@6 c#2@2 ~@3] [~@4 d2 ~@6 d2@2 ~@3] [~@4 c#2 ~@6 c#2@2 ~@3]!2>",
})).s("ot_pop_fret").gain(level(0.576, {G: 1.15, S: 1.15, V: 1.15})).orbit(BUS.feature).postgain(1)

riff: note(part({
  I: `<
    [c#1@6 c#1@2 c#1@5 c#1@3]
    [d1@6 d1@2 d1@5 d1@3]
    [c#1@6 c#1@2 c#1@5 c#1@3]
    [b1@3 b1@2 b1 b1@2 b1@3 b1@3 b1@2]
  >`,
  V: `<
    [c#1@3 c#1@3 c#1@4 c#1@2 c#1@2 c#1@2]
    [d1@3 d1@3 d1@2 d1 d1@3 d1@3 d1]
    [c#1 c#1@2 c#1@3 c#1@3 c#1@3 c#1 c#1@3]
    [b1@3 b1@2 b1 b1@2 b1@3 b1@3 b1@2]
  >`,
  A: 'V',
  H: `<
    [c#1@3 c#1@3 c#1@4 c#1@2 c#1@2 c#1@2]
    [f#1@3 f#1@3 f#1@2 f#1 f#1@3 f#1@3 f#1]
    [d1 d1@2 d1@3 d1@3 d1@3 d1 d1@3]
    [c#1@3 c#1@2 c#1 c#1@2 c#1@3 c#1@3 c#1@2]
  >`,
  L: `<
    [[f#1,c#1]@6 c#1@2 c#1@3 c#1 c#1@2 c#1@2]
    [f#1@3 f#1@3 f#1 f#1 f#1@4 f#1@2 f#1@2]
    [d1@3 d1@3 d1@2 d1@3 d1@3 d1@2]
    [c#1@2 c#1 c#1 c#1@2 c#1@2 c#1@3 c#1@3 c#1 c#1]
  >`,
  R: `<
    [c#1@6 c#1@2 c#1@3 c#1 c#1@2 c#1@2]
    [f#1@3 f#1@3 f#1 f#1 f#1@4 f#1@2 f#1@2]
    [d1@3 d1@3 d1@2 d1@3 d1@3 d1@2]
    [c#1@2 c#1 c#1 c#1@2 c#1@2 c#1@3 c#1@3 c#1 c#1]
  >`,
  C: 'R',
  S: "<c#1 ~!3>",
  F: 'R',
  X: 'R',
})).s("ot_palm").withHap(mute(1.67)).gain(level(1.273, {L: 0.65, S: 1.15, V: 0.75})).velocity("[1.15 1 1 1]*4").layer((x) => x.n(irand(3)).pan(0.144), (x) => x.n(irand(3).add(1).mod(3)).pan(0.856).nudge(.003)).layer((x) => x.orbit(BUS.guitar), (x) => x.orbit(BUS.pulse).mul(gain(0.291))).postgain(1)

ring: note(part({
  G: "<[[f#1,c#1]] d1 c#1 b1>",
  L: "<c#1 [~ f#1] d1 [~ c#1]>",
  R: "<[[f#1,c#1]] [~ f#1] d1 [~ c#1]>",
  C: 'R',
  S: "<[[c#1,f#1]] d1 c#1 b1>",
  F: 'L',
  X: 'L',
})).s("ot_ring").withHap(mute(7)).gain(level(1.245, {G: 0.3, L: 0.65, S: 0.3})).layer((x) => x.n(irand(3)).pan(0.136), (x) => x.n(irand(3).add(1).mod(3)).pan(0.864).nudge(.003)).orbit(BUS.guitar).postgain(1)

edge: note(part({
  I: `<
    [~ c#1 ~@7 c#1 ~@4 c#1 ~]
    [~ d1 ~@7 d1 ~@4 d1 ~]
    [~ c#1 ~@7 c#1 ~@4 c#1 ~]
    [~ b1 ~@7 b1 ~@2 b1 ~@3]
  >`,
  V: `<
    [~ c#1 ~@2 c#1 ~@2 c#1 ~@8]
    [~ d1 ~@2 d1 ~@5 d1 ~@2 d1 ~@2]
    [~@4 c#1 ~@2 c#1 ~@2 c#1 ~@3 c#1 ~]
    [~ b1 ~@7 b1 ~@2 b1 ~@3]
  >`,
  A: 'V',
  H: `<
    [c#2 c#1 ~@2 c#1 ~ c#2 c#1 ~@2 c#2 ~ c#2 ~ c#2 ~]
    [f#2 f#1 ~@2 f#1 ~ f#2 ~ f#2 ~ f#1 ~ f#2 f#1 ~@2]
    [d2 ~@3 d1 ~ d2 d1 ~@2 d1 ~ d2 ~ d1 ~]
    [c#2 c#1 ~@4 c#2 ~ c#2 c#1 ~@2 c#1 ~ c#2 ~]
  >`,
  L: "<[f#2 ~@8 c#1 ~@6] [~ f#1 ~@2 f#1 ~@11] [~@4 d1 ~@4 d1 ~@2 d1 ~@3] [~ ~ ~ c#1]>",
  R: "<[~@9 c#1 ~@6] [~ f#1 ~@2 f#1 ~@11] [~@4 d1 ~@4 d1 ~@2 d1 ~@3] [~ ~ ~ c#1]>",
  C: 'R',
  F: `<
    [c#2 ~@5 c#2 ~ c#2 c#1 ~@2 c#2 ~ c#2 ~]
    [f#2 f#1 ~@2 f#1 ~ f#2 ~ f#2 ~@3 f#2 ~ f#2 ~]
    [d2 ~@3 d1 ~ d2 ~ d2 d1 ~@2 d1 ~ d2 ~]
    [c#2 c#2 c#2 c#2 c#2 ~ c#1 c#2]
  >`,
  X: 'F',
})).s("ot_palm").gain(level(1.061, {F: 0.75, H: 0.5, L: 0.65, V: 0.75, X: 0.75})).layer((x) => x.n(irand(3)).pan(0.136), (x) => x.n(irand(3).add(1).mod(3)).pan(0.864).nudge(.003)).orbit(BUS.edge).postgain(1)

chug: note(part({
  S: "<c#1 ~!3>",
  W: `<
    [c#1 ~ ~ c#1 ~ c#1 ~ ~]
    [d1@2 ~ d1@2 ~ d1@2 ~@2 d1@2 d1@2 d1@2]
    [c#1 ~@2 c#1 c#1 ~ c#1 ~@2 c#1 c#1 ~ c#1 ~ c#1 ~]
    [c#1 c#1 ~ c#1 c#1 ~ c#1 c#1 ~ c#1 c#1 c#1 ~@4]
  >`,
})).s("ot_dead").gain(level(1.669)).layer((x) => x.n(irand(6)).pan(0.158), (x) => x.n(irand(6).add(2).mod(6)).pan(0.842).nudge(.003)).layer((x) => x.orbit(BUS.guitar), (x) => x.orbit(BUS.pulse).mul(gain(0.415)), (x) => x.orbit(BUS.edge).mul(gain(0.77))).postgain(1)

bass: note(part({
  I: `<
    [c#1@6 c#1@2 c#1@5 c#1@3]
    [d1@6 d1@2 d1@5 d1@3]
    [c#1@6 c#1@2 c#1@5 c#1@3]
    [b1@3 b1@2 b1 b1@2 b1@3 b1@3 b1@2]
  >`,
  V: `<
    [c#1 ~ ~ c#1 ~ c#1 c#1 c#1]
    [d1 ~ ~ d1 d1 ~ d1 ~]
    [c#1 ~ ~ c#1 ~ ~ c#1 ~]
    [b1 ~ ~ b1 b1 ~ ~ b1]
  >`,
  A: `<
    [c#1@3 c#1@3 c#1@4 c#1@2 c#1@2 c#1@2]
    [d1@3 d1@3 d1@2 d1 d1@3 d1@3 d1]
    [c#1 c#1@2 c#1@3 c#1@3 c#1@3 c#1 c#1@3]
    [b1@3 b1@2 b1 b1@2 b1@3 b1@3 b1@2]
  >`,
  H: `<
    [c#1@3 c#1@3 c#1@4 c#1@2 c#1@2 c#1@2]
    [f#1@3 f#1@3 f#1@2 f#1 f#1@3 f#1@3 f#1]
    [d1 d1@2 d1@3 d1@3 d1@3 d1 d1@3]
    [c#1@3 c#1@2 c#1 c#1@2 c#1@3 c#1@3 c#1@2]
  >`,
  L: `<
    [c#1@6 c#1@2 c#1@3 c#1 c#1@2 c#1@2]
    [f#1@3 f#1@3 f#1 f#1 f#1@4 f#1@2 f#1@2]
    [d1@3 d1@3 d1@2 d1@3 d1@3 d1@2]
    [c#1@2 c#1 c#1 c#1@2 c#1@2 c#1@3 c#1@3 c#1 c#1]
  >`,
  R: 'L',
  C: 'L',
  W: `<
    [c#1 ~ ~ c#1 ~ c#1 ~ ~]
    [d1@2 ~ d1@2 ~ d1@2 ~@2 d1@2 d1@2 d1@2]
    [c#1 ~@2 c#1 c#1 ~ c#1 ~@2 c#1 c#1 ~ c#1 ~ c#1 ~]
    [c#1 c#1 ~ c#1 c#1 ~ c#1 c#1 ~ c#1 c#1 c#1 ~@4]
  >`,
  F: 'L',
  X: 'L',
})).s("ot_bass").gain(level(0.9, {W: 1.35})).velocity("[1.15 1 1 1 1 1 1 1 1.15 1 1 1 1.15 1 1 1]").layer((x) => x.orbit(BUS.bass), (x) => x.orbit(BUS.pulse).mul(gain(0.655))).postgain(1)

drums: s(part({
  I: `<
    [ot_kick ~ ~ ot_kick [ot_kick,ot_snare] ~ ~ ~]
    [ot_kick ~ ~ ot_kick [ot_snare,ot_kick] ~ ~ ~]
    [ot_kick ~@5 ot_kick ~ [ot_kick,ot_snare] ~@4 ot_kick ~@2]
    [ot_kick ~@2 ot_kick ~ ot_kick ot_kick ~ [ot_snare,ot_kick] ~@2 ot_kick ot_snare ot_tomhi [ot_tommid,ot_kick] ot_tomlow]
  >`,
  G: `<
    [ot_kick ~ ~ [ot_hat,ot_kick] [ot_rimsnare,ot_snare] ot_kick ~ [ot_halfhat,ot_kick]]
    [ot_kick ~ ~ [ot_hat,ot_kick] [ot_snare,ot_rimsnare] ot_kick ~ [ot_halfhat,ot_kick]]
    [ot_kick ~ ~ [ot_hat,ot_kick] [ot_snare,ot_rimsnare] ot_kick ~ [ot_kick,ot_halfhat]]
    [ot_kick ~ ~ [ot_kick,ot_hat] [ot_snare,ot_rimsnare] ot_kick ~ [ot_kick,ot_halfhat]]
  >`,
  V: `<
    [ot_kick ot_kick ot_kick ot_kick ot_snare ~ ot_kick ~ ot_kick ot_kick ot_kick ot_kick [ot_kick,ot_snare] ~ ot_kick ~]
    [ot_kick ~@2 ot_kick ot_snare ~ ot_kick ~ ot_kick ot_kick ~@2 [ot_kick,ot_snare] ~@2 ot_kick]
    [ot_kick ot_kick ot_kick ot_kick ot_snare ~ ot_kick ~ ot_kick ot_kick ot_kick ot_kick [ot_snare,ot_kick] ot_kick ~@2]
    [ot_kick ~@2 ot_kick ot_snare ot_kick ot_kick ~ ot_kick ~@2 ot_kick ot_snare ot_tomhi [ot_kick,ot_tommid] ot_tomlow]
  >`,
  A: `<
    [ot_kick ot_kick ot_kick ot_kick ot_snare ~ ot_kick ~ ot_kick ot_kick ot_kick ot_kick [ot_kick,ot_snare] ~ ot_kick ~]
    [ot_kick ~@2 ot_kick ot_snare ~ ot_kick ~ ot_kick ot_kick ~@2 [ot_snare,ot_kick] ~@2 ot_kick]
    [ot_kick ot_kick ot_kick ot_kick ot_snare ~ ot_kick ~ ot_kick ot_kick ot_kick ot_kick [ot_kick,ot_snare] ot_kick ~@2]
    [ot_kick ~@2 ot_kick ot_snare ot_kick ot_kick ~ ot_kick ~@2 ot_kick ot_snare ot_tomhi [ot_kick,ot_tommid] ot_tomlow]
  >`,
  H: `<
    [ot_kick ot_kick ot_kick ot_kick ot_snare ~ ot_kick ~ ot_kick ot_kick ot_kick ot_kick [ot_snare,ot_kick] ~ ot_kick ~]
    [ot_kick ~@2 ot_kick ot_snare ~ ot_kick ~ ot_kick ot_kick ~@2 [ot_snare,ot_kick] ~@2 ot_kick]
    [ot_kick ot_kick ot_kick ot_kick ot_snare ~ ot_kick ~ ot_kick ot_kick ot_kick ot_kick [ot_kick,ot_snare] ot_kick ~@2]
    [ot_kick ~@2 ot_kick ot_snare ot_kick ot_kick ~ ot_kick ~@2 ot_kick ot_snare ot_tomhi [ot_tommid,ot_kick] ot_tomlow]
  >`,
  L: `<
    [ot_kick ~@2 ot_kick ot_snare ~ ot_kick ~ ot_kick ~ ot_kick ~ [ot_kick,ot_snare] ~ ot_kick ~]!2
    [ot_kick ~@2 ot_kick ot_snare ~ ot_kick ~ ot_kick ~ ot_kick ~ ot_snare ~ ot_kick ~]
    [ot_kick ~@2 ot_kick [ot_snare,ot_kick] ~ ot_kick ~ ot_kick ~ ot_kick ~ ot_snare ~ ot_kick ~]
  >`,
  R: `<
    [ot_kick ot_kick ot_kick ot_kick ot_snare ~ ot_kick ot_kick ot_kick ot_rimsnare ot_kick ot_kick [ot_kick,ot_snare] ~ ot_kick ~]
    [ot_kick ~ ot_kick ot_kick [ot_kick,ot_snare] ot_kick ot_rimsnare ot_kick ot_kick ot_kick ot_kick ot_kick [ot_kick,ot_snare] ~ ot_kick ot_kick]
    [ot_kick ot_kick [ot_kick,ot_rimsnare] ~ ot_snare ot_kick ot_kick ot_kick ot_kick ~ ot_kick ~ [ot_kick,ot_snare] ot_kick ot_kick ot_kick]
    [ot_kick ot_kick ~ ot_kick [ot_kick,ot_snare] ~ ot_kick ot_kick ot_kick ot_kick ot_kick ot_rimsnare [ot_kick,ot_snare] ot_tomhi ot_tommid [ot_tomlow,ot_kick]]
  >`,
  C: 'R',
  S: `<
    [ot_kick ~ ~ [ot_kick,ot_hat] [ot_snare,ot_rimsnare] ot_kick ~ [ot_kick,ot_halfhat]]
    [ot_kick ~ ~ [ot_hat,ot_kick] [ot_rimsnare,ot_snare] ot_kick ~ [ot_halfhat,ot_kick]]
    [ot_kick ~ ~ [ot_kick,ot_hat] [ot_snare,ot_rimsnare] ot_kick ~ [ot_halfhat,ot_kick]]
    [ot_kick ~ ~ [ot_kick,ot_hat] [ot_rimsnare,ot_snare] ot_kick ~ [ot_halfhat,ot_kick]]
  >`,
  W: `<
    [ot_kick ~ ~ ot_kick ot_snare ot_kick ~ ~]
    [ot_kick ~@2 ot_kick ~@2 ot_kick ~ ot_snare ~ ot_kick ~ ot_kick ~ ot_kick ~]
    [ot_kick ~@2 ot_kick ot_kick ~ ot_kick ~ ot_snare ot_kick ot_kick ~ ot_kick ~ ot_kick ~]
    [ot_kick ot_kick ~ ot_kick ot_kick ~ ot_kick ot_kick ot_snare [ot_kick,ot_tomhi] [ot_kick,ot_tommid] [ot_kick,ot_tomlow] ~@4]
  >`,
  W3: `<
    [ot_kick ~ ot_kick ot_kick ~@2 ot_kick ot_kick ot_snare ~ ot_kick ot_kick ~@2 ot_kick ~]
    [ot_kick ot_kick ~ ot_kick ot_kick ~ ot_kick ot_kick ot_snare ~ ot_kick ot_kick ot_kick ~ ot_kick ot_kick]
    [ot_kick ot_kick ~ ot_kick ot_kick ot_kick ot_kick ot_kick ot_snare ot_kick ot_kick ot_kick ot_kick ot_kick ot_kick ot_kick]
    [ot_kick ot_kick ot_kick ot_kick ot_kick ot_kick ot_kick ot_kick [ot_snare,ot_kick] [ot_tomhi,ot_kick] [ot_tommid,ot_kick] [ot_kick,ot_tomlow] [ot_snare,ot_kick] ot_rimsnare [ot_tomhi,ot_kick] [ot_tomlow,ot_kick]]
  >`,
  A2: `<
    [ot_kick ot_kick ot_kick ot_kick ot_snare ~ ot_kick ~ ot_kick ot_kick ot_kick ot_kick [ot_snare,ot_kick] ~ ot_kick ~]
    [ot_kick ~@2 ot_kick ot_snare ~ ot_kick ~ ot_kick ot_kick ~@2 [ot_kick,ot_snare] ~@2 ot_kick]
    [ot_kick ot_kick ot_kick ot_kick ot_snare ~ ot_kick ~ ot_kick ot_kick ot_kick ot_kick [ot_kick,ot_snare] ot_kick ~@2]
    [ot_kick ~@2 ot_kick ot_snare ot_kick ot_kick ~ ot_kick ~@2 ot_kick ot_snare ot_tomhi [ot_tommid,ot_kick] ot_tomlow]
  >`,
  H2: `<
    [ot_kick ot_kick ot_kick ot_kick ot_snare ~ ot_kick ~ ot_kick ot_kick ot_kick ot_kick [ot_kick,ot_snare] ~ ot_kick ~]
    [ot_kick ~@2 ot_kick ot_snare ~ ot_kick ~ ot_kick ot_kick ~@2 [ot_kick,ot_snare] ~@2 ot_kick]
    [ot_kick ot_kick ot_kick ot_kick ot_snare ~ ot_kick ~ ot_kick ot_kick ot_kick ot_kick [ot_kick,ot_snare] ot_kick ~@2]
    [ot_kick ~@2 ot_kick ot_snare ot_kick ot_kick ~ ot_kick ~@2 ot_kick ot_snare ot_tomhi [ot_tommid,ot_kick] ot_tomlow]
  >`,
  F: `<
    [ot_kick ot_kick ot_kick ot_kick [ot_kick,ot_snare] ~ ot_kick ot_kick ot_kick ot_rimsnare ot_kick ot_kick [ot_kick,ot_snare] ~ ot_kick ~]
    [ot_kick ~ ot_kick ot_kick [ot_kick,ot_snare] ot_kick ot_rimsnare ot_kick ot_kick ot_kick ot_kick ot_kick [ot_kick,ot_snare] ~ ot_kick ot_kick]
    [ot_kick ot_kick [ot_kick,ot_rimsnare] ~ [ot_kick,ot_snare] ot_kick ot_kick ot_kick ot_kick ~ ot_kick ~ [ot_kick,ot_snare] ot_kick ot_kick ot_kick]
    [ot_kick ot_kick ~ ot_kick [ot_kick,ot_snare] ~ ot_kick ot_kick ot_kick ot_kick ot_kick ot_rimsnare [ot_kick,ot_snare] ot_tomhi ot_tommid [ot_tomlow,ot_kick]]
  >`,
  X: `<
    [ot_kick ot_kick ot_kick ot_kick ot_snare ~ ot_kick ~ ot_kick ot_kick ot_kick ot_kick [ot_kick,ot_snare] ~ ot_kick ~]
    [ot_kick ~@2 ot_kick ot_snare ~ ot_kick ot_kick ot_kick ~@3 [ot_kick,ot_snare] ~ ot_kick ~]
    [ot_kick ot_kick ot_kick ot_kick ot_snare ~ ot_kick ~ ot_kick ot_kick ot_kick ot_kick ot_snare ~ ot_kick ~]
    [ot_kick ~ ot_kick ot_kick [ot_kick,ot_snare] ~ ot_kick ~ ot_kick ~@2 ot_kick ot_snare ot_tomhi [ot_kick,ot_tommid] [ot_tomlow,ot_kick]]
  >`,
})).gain(level(0.8067, {G: 0.8, S: 0.8, W2: 0.9, W3: 0.85})).fmap(byDrum({ot_halfhat: 0.16, ot_hat: 0.19, ot_kick: 1, ot_rimsnare: 0.34, ot_snare: 1.18, ot_tomhi: 0.65, ot_tomlow: 0.9, ot_tommid: 0.8})).velocity("[1.25 1 1 1 1 0.9 1 0.8 1.25 1 1 1 1 1 1 1]").layer((x) => x.orbit(BUS.kit), (x) => x.orbit(BUS.pulse).mul(gain(0.238))).postgain(1)

cymbals: s(part({
  I: `<
    [ot_hat ot_hat ot_hat ot_halfhat ot_hat ot_hat ot_hat ot_halfhat]!3
    [ot_hat ot_hat ot_hat ot_halfhat ot_hat ot_hat ot_hat [ot_halfhat,ot_crash2]]
  >`,
  G: "<[ot_bell ot_ride ~ ~] [~ ot_ride ~ ~]!3>",
  V: `<
    [~ ot_hat ot_hat ot_halfhat ot_hat ot_hat ot_hat ot_halfhat]
    [ot_hat ot_hat ot_hat ot_halfhat ot_hat ot_hat ot_hat ot_halfhat]!2
    [ot_hat ot_hat ot_hat ot_halfhat ot_hat ot_hat ot_hat [ot_crash2,ot_halfhat]]
  >`,
  A: `<
    [[ot_crash,ot_ride] ot_ride ot_ride ot_halfhat ot_ride ot_ride ot_ride ot_halfhat]
    [ot_ride ot_ride ot_ride ot_halfhat ot_ride ot_ride ot_ride ot_halfhat]!2
    [ot_ride ot_ride ot_ride ot_halfhat ot_ride ot_ride ot_ride [ot_halfhat,ot_crash2]]
  >`,
  H: `<
    [[ot_ride,ot_crash] ot_ride ot_ride ot_halfhat ot_ride ot_ride ot_ride ot_halfhat]
    [ot_ride ot_ride ot_ride ot_halfhat ot_ride ot_ride ot_ride ot_halfhat]!2
    [ot_ride ot_ride ot_ride ot_halfhat ot_ride ot_ride ot_ride [ot_halfhat,ot_crash2]]
  >`,
  L: "<[[ot_crash,ot_hat,ot_ride] ot_hat ot_hat ot_hat ot_hat ot_hat ot_hat ot_hat] ot_hat*8!3>",
  R: `<
    [[ot_crash,ot_ride] ot_ride ot_ride ot_halfhat ot_ride ot_ride ot_ride ot_halfhat]
    [ot_ride ot_ride ot_ride ot_halfhat ot_ride ot_ride ot_ride ot_halfhat]!3
  >`,
  C: 'R',
  S: "<[ot_china ot_ride ~ ~] [~ ot_ride ~ ~]!3>",
  W: "<ot_ride*4!2 ot_ride*8 [ot_ride ot_ride ot_ride ot_ride ot_ride ot_ride ~ ~]>",
  W2: `<
    [[ot_ride,ot_china] ot_ride ot_ride ot_ride ot_ride ot_ride ot_ride ot_ride]
    ot_ride*8!2
    [ot_ride ot_ride ot_ride ot_ride ot_ride ot_ride ~ ~]
  >`,
  W3: `<
    [[ot_crash,ot_ride] ot_ride ot_ride ot_ride ot_ride ot_ride ot_ride ot_ride]
    ot_ride*8!2
    [ot_ride ot_ride ot_ride ot_ride ot_ride ot_ride ~ ~]
  >`,
  A2: `<
    [ot_crash ot_ride ot_ride ot_halfhat ot_ride ot_ride ot_ride ot_halfhat]
    [ot_ride ot_ride ot_ride ot_halfhat ot_ride ot_ride ot_ride ot_halfhat]!2
    [ot_ride ot_ride ot_ride ot_halfhat ot_ride ot_ride ot_ride [ot_crash2,ot_halfhat]]
  >`,
  H2: `<
    [[ot_ride,ot_crash] ot_ride ot_ride ot_halfhat ot_ride ot_ride ot_ride ot_halfhat]
    [ot_ride ot_ride ot_ride ot_halfhat ot_ride ot_ride ot_ride ot_halfhat]!2
    [ot_ride ot_ride ot_ride ot_halfhat ot_ride ot_ride ot_ride [ot_crash2,ot_halfhat]]
  >`,
  F: `<
    [[ot_ride,ot_crash] ot_ride ot_ride ot_halfhat ot_ride ot_ride ot_ride ot_halfhat]
    [ot_ride ot_ride ot_ride ot_halfhat ot_ride ot_ride ot_ride ot_halfhat]!3
  >`,
  X: `<
    [[ot_crash,ot_ride] ot_ride ot_ride ot_halfhat ot_ride ot_ride ot_ride ot_halfhat]
    [ot_ride ot_ride ot_ride ot_halfhat ot_ride ot_ride ot_ride ot_halfhat]!2
    [ot_ride ot_ride ot_ride ot_halfhat ot_ride ot_ride ot_ride [ot_crash2,ot_halfhat]]
  >`,
})).gain(level(0.2474, {G: 0.85, I: 1.1, S: 0.85})).fmap(byDrum({ot_bell: 1.51, ot_china: 1.84, ot_crash: 1.37, ot_crash2: 0.98, ot_halfhat: 0.64, ot_hat: 0.81, ot_ride: 1})).velocity("[1.1 1 0.7 1 1.1 1 1 1]*2").pan(0.393).orbit(BUS.cym).postgain(1)

blast: s(part({
  I: `<
    [~ ot_halfhat ot_halfhat ot_halfhat]
    [ot_crash2 ot_halfhat ot_halfhat ot_halfhat]
    [ot_crash2 ot_kick ot_kick ot_kick [ot_halfhat,ot_kick] ot_kick ~ ot_kick ot_halfhat ot_kick ot_kick ot_kick [ot_kick,ot_halfhat] ~ ot_kick ot_kick]
    [ot_crash2 ot_kick ot_kick ~ [ot_halfhat,ot_kick] ~@2 ot_kick ot_halfhat ot_kick ot_kick ~ [ot_halfhat,ot_kick] ot_kick ~ ot_kick]
  >`,
  G: "~ ot_bell ~ ot_bell ~ ot_bell ~ ot_bell",
  V: `<
    [~@4 [ot_kick,ot_halfhat] ot_kick ~ ot_kick ot_halfhat ~@3 ot_halfhat ot_kick ~ ot_kick]
    [ot_crash2 ot_kick ot_kick ~ [ot_kick,ot_halfhat] ot_kick ~ ot_kick ot_halfhat ~ ot_kick ot_kick ot_halfhat ot_kick ot_kick ~]
    [ot_crash2 ~ ot_snare ~ [ot_halfhat,ot_kick] ot_kick ot_snare ot_kick ot_halfhat ~ ot_snare ~ ot_halfhat ~ [ot_kick,ot_snare] ot_kick]
    [ot_crash2 ot_kick ot_kick ~ [ot_halfhat,ot_kick] ~@2 ot_kick ot_halfhat ot_kick ot_kick ~ [ot_kick,ot_halfhat] ot_kick ~ ot_kick]
  >`,
  A: `<
    [ot_crash2 ~@3 [ot_halfhat,ot_kick] ot_kick ~ ot_kick ot_halfhat ~@3 ot_halfhat ot_kick ~ ot_kick]
    [ot_crash2 ot_kick ot_kick ~ [ot_kick,ot_halfhat] ot_kick ~ ot_kick ot_halfhat ~ ot_kick ot_kick ot_halfhat ot_kick ot_kick ~]
    [ot_crash2 ~ ot_snare ~ [ot_kick,ot_halfhat] ot_kick ot_snare ot_kick ot_halfhat ~ ot_snare ~ ot_halfhat ~ [ot_kick,ot_snare] ot_kick]
    [ot_crash2 ot_kick ot_kick ~ [ot_kick,ot_halfhat] ~@2 ot_kick ot_halfhat ot_kick ot_kick ~ [ot_kick,ot_halfhat] ot_kick ~ ot_kick]
  >`,
  H: `<
    [ot_crash2 ~ ot_snare ~ [ot_kick,ot_halfhat] ot_kick ot_snare ot_kick ot_halfhat ~ ot_snare ~ ot_halfhat ot_kick ot_snare ot_kick]
    [ot_crash2 ot_kick [ot_snare,ot_kick] ~ [ot_halfhat,ot_kick] ot_kick ot_snare ot_kick ot_halfhat ~ [ot_kick,ot_snare] ot_kick ot_halfhat ot_kick [ot_snare,ot_kick] ~]
    [ot_crash2 ~ ot_snare ~ [ot_kick,ot_halfhat] ot_kick ot_snare ot_kick ot_halfhat ~ ot_snare ~ ot_halfhat ~ [ot_kick,ot_snare] ot_kick]
    [ot_crash2 ot_kick [ot_snare,ot_kick] ~ [ot_halfhat,ot_kick] ~ ot_snare ot_kick ot_halfhat ot_kick [ot_kick,ot_snare] ~ [ot_kick,ot_halfhat] ot_kick ot_snare ot_kick]
  >`,
  L: "<ot_crash2 ~!3>",
  R: `<
    [ot_bell ot_kick ot_kick ot_kick ot_bell ~ ot_kick ot_kick ot_bell ~ ot_kick ot_kick ot_bell ~ ot_kick ~]
    [ot_bell ~ ot_kick ot_kick ot_bell ot_kick ~ ot_kick ot_bell ot_kick ot_kick ot_kick ot_bell ~ ot_kick ot_kick]
    [ot_bell ot_kick ot_kick ~ ot_bell ot_kick ot_kick ot_kick ot_bell ~ ot_kick ~ ot_bell ot_kick ot_kick ot_kick]
    [ot_bell ot_kick ~ ot_kick ot_bell ~ ot_kick ot_kick ot_bell ot_kick ot_kick ~ ot_bell ~@2 ot_kick]
  >`,
  C: 'R',
  S: 'G',
  W: `<
    ot_tomlow*4!2
    [ot_tomlow ot_tommid ot_tomlow ot_tommid ot_tomlow ot_tommid ot_tomlow ot_tommid]
    [ot_tomlow ot_tommid ot_tomlow ot_tommid ot_tomlow ot_tommid ~ ~]
  >`,
  A2: `<
    [~@4 [ot_kick,ot_halfhat] ot_kick ~ ot_kick ot_halfhat ~@3 ot_halfhat ot_kick ~ ot_kick]
    [ot_crash2 ot_kick ot_kick ~ [ot_halfhat,ot_kick] ot_kick ~ ot_kick ot_halfhat ~ ot_kick ot_kick ot_halfhat ot_kick ot_kick ~]
    [ot_crash2 ~ ot_snare ~ [ot_kick,ot_halfhat] ot_kick ot_snare ot_kick ot_halfhat ~ ot_snare ~ ot_halfhat ~ [ot_snare,ot_kick] ot_kick]
    [ot_crash2 ot_kick ot_kick ~ [ot_halfhat,ot_kick] ~@2 ot_kick ot_halfhat ot_kick ot_kick ~ [ot_kick,ot_halfhat] ot_kick ~ ot_kick]
  >`,
  H2: `<
    [ot_crash2 ~ ot_snare ~ [ot_kick,ot_halfhat] ot_kick ot_snare ot_kick ot_halfhat ~ ot_snare ~ ot_halfhat ot_kick ot_snare ot_kick]
    [ot_crash2 ot_kick [ot_kick,ot_snare] ~ [ot_halfhat,ot_kick] ot_kick ot_snare ot_kick ot_halfhat ~ [ot_snare,ot_kick] ot_kick ot_halfhat ot_kick [ot_kick,ot_snare] ~]
    [ot_crash2 ~ ot_snare ~ [ot_halfhat,ot_kick] ot_kick ot_snare ot_kick ot_halfhat ~ ot_snare ~ ot_halfhat ~ [ot_snare,ot_kick] ot_kick]
    [ot_crash2 ot_kick [ot_snare,ot_kick] ~ [ot_halfhat,ot_kick] ~ ot_snare ot_kick ot_halfhat ot_kick [ot_kick,ot_snare] ~ [ot_halfhat,ot_kick] ot_kick ot_snare ot_kick]
  >`,
  F: 'R',
  X: `<
    [~@4 [ot_kick,ot_halfhat] ot_kick ~ ot_kick ot_halfhat ~@3 ot_halfhat ot_kick ~ ot_kick]
    [ot_crash2 ot_kick ot_kick ~ [ot_halfhat,ot_kick] ot_kick ~@2 ot_halfhat ot_kick ot_kick ot_kick ot_halfhat ot_kick ~ ot_kick]
    [ot_crash2 ~ ot_snare ~ [ot_kick,ot_halfhat] ot_kick ot_snare ot_kick ot_halfhat ~ ot_snare ~ [ot_halfhat,ot_kick] ot_kick ot_snare ot_kick]
    [ot_crash2 ot_kick ~@2 ot_halfhat ot_kick ~ ot_kick ot_halfhat ot_kick ot_kick ~ [ot_halfhat,ot_kick] ot_kick ~@2]
  >`,
})).gain(level(1.126, {C: 0.4, F: 0.45, G: 0.8, R: 0.45, S: 0.85})).fmap(byDrum({ot_bell: 0.19, ot_crash2: 0.16, ot_halfhat: 0.16, ot_kick: 1, ot_snare: 0.87, ot_tomlow: 0.54, ot_tommid: 0.53})).velocity("[1 1 1 0.75 1 1 1 1 1 1 1 1 1 1 1 1]").pan(0.551).orbit(BUS.blast).postgain(1)

air: s(part({
  I: "<~!3 [~ ~ ~ ~ ~ swell156 ~ ~]>",
  V: 'I',
  A: "<subdrop ~!2 [~ ~ ~ ~ ~ swell156 ~ ~]>",
  H: 'A',
  L: 'A',
  R: 'A',
  C: 'A',
  F: 'A',
  X: 'I',
})).gain(level(1.465)).fmap(byDrum({subdrop: 1.94, swell156: 1})).pan(0.465).orbit(BUS.air).postgain(1)

scene: s('ot_scene').n(arrange(...FORM.map((name, i) => [4, pure(i)])))

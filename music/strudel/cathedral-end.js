setcpm(132 / 4)
samples('./audio/strudel.json')
const PACK = 'project://folder/overtime/'
const overtime = await fetch(PACK + 'overtime.mjs')
  .then((res) => res.text())
  .then((code) => import(URL.createObjectURL(new Blob([code], {type: 'text/javascript'}))))
  .then((pack) => pack.register(globalThis, PACK))

const BPM = 132
const DOTTED_EIGHTH = 45 / BPM
const PLAY_LAYER = 'song'
const FORM = ['I', 'G', 'A', 'B', 'H', 'V', 'T', 'C', 'E', 'W', 'D', 'D2', 'Z', 'B2', 'C2', 'X']
const LAYER_OF = {A: 'drive', B: 'final', C: 'drive', D: 'final', E: 'drive', G: 'menu', H: 'final', I: 'menu', T: 'final', V: 'drive', W: 'drive', X: 'final', Z: 'final'}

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
const CYCLES = FORM.length * 4
const midiOf = (value) => (typeof value === 'number' ? value : noteToMidi(value))
const spot = (cycle) => ((cycle % CYCLES) + CYCLES) % CYCLES
const legato = (pattern) => {
  const haps = pattern.queryArc(0, CYCLES).filter((hap) => hap.hasOnset()).sort((a, b) => a.whole.begin - b.whole.begin)
  const glides = new Map(haps.map((hap, i) => {
    const before = haps[i - 1]
    const joined = before && hap.whole.begin - before.whole.end < 1 / 64
    return [spot(hap.whole.begin.valueOf()), joined ? midiOf(before.value.note) - midiOf(hap.value.note) : 0]
  }))
  return pattern.withHap((hap) => hap.withValue((value) => ({...value, glide: glides.get(spot(hap.whole.begin.valueOf())) ?? 0})))
}
const only = (names) => arrange(...FORM.map((name) => [4, pure(names.includes(name) ? 1 : 0)]))

const BUS = {chip: 101, clean: 102, guest: 103, pulse: 104, guitar: 105, bass: 106, kit: 107, cym: 108, lead: 109, blast: 110, edge: 111, scream: 112, air: 113, feature: 114}
const SCENES = {menu: [1, 0, 0], drive: [0.83, 0.72, 0], final: [0.76, 0.82, 0.92]}
const BOOST = {}
await overtime.mix({
  bpm: BPM,
  buses: [
    {orbit: BUS.chip, kind: 'solo', scale: [0.573365, 0.284387], echo: 0.15, width: 1, weights: [0.45, 0.088, 0.08]},
    {orbit: BUS.scream, kind: 'solo', scale: [0.175487, 0.18085], echo: 0.15, width: 1, weights: [0, 0, 0.143]},
    {orbit: BUS.lead, kind: 'solo', scale: [0.416029, 0.278839], echo: 0.25, width: 1, weights: [0.1909, 0.2988, 0.06308]},
    {orbit: BUS.guest, kind: 'solo', scale: [0.68145, 0.281702], echo: 0.15, width: 0.6, weights: [0.14726, 0.04179, 0.0199]},
    {orbit: BUS.clean, kind: 'solo', scale: [0.639376, 0.285068], echo: 0.25, width: 1, weights: [0.32, 0.058, 0]},
    {orbit: BUS.kit, kind: 'drums', scale: [0.508073, 0.255634], echo: 0, width: 1, weights: [0, 0.89, 0]},
    {orbit: BUS.blast, kind: 'drums', scale: [0.302894, 0.236441], echo: 0, width: 1, weights: [0, 0, 0.67]},
    {orbit: BUS.cym, kind: 'drums', scale: [0.163789, 0.217747], echo: 0, width: 1, weights: [0, 0.175, 0]},
    {orbit: BUS.guitar, kind: 'guitar', scale: [0.820919, 0.292323], echo: 0, width: 1, weights: [0.31, 1.08, 0.12]},
    {orbit: BUS.edge, kind: 'guitar', scale: [0.406357, 0.277948], echo: 0, width: 1, weights: [0, 0.057, 0.69]},
    {orbit: BUS.bass, kind: 'bass', scale: [0.681131, 0.271557], echo: 0, width: 1, weights: [0, 0.52, 0]},
    {orbit: BUS.pulse, kind: 'plain', scale: [0.615722, 0.281319], echo: 0, width: 1, weights: [0.88, 0, 0]},
    {orbit: BUS.air, kind: 'plain', scale: [0.105532, 0.137547], echo: 0, width: 1, weights: [0.062, 0.14, 0.037]},
  ],
  feature: {orbit: BUS.feature, weights: [0.12, 0.185, 0.092], space: true},
  layers: [0.517327, 0.480768, 0.53256],
  final: 0.735026,
  sections: FORM.map((name) => SCENES[layerOf(name)].map((gain, j) => gain * (BOOST[name]?.[j] ?? 1))),
})

chip: note(part({
  I: "<[b4@3 a#4 b4@2 f#4@2] [g4@3 f#4 e4 d4@3] [e4 f#4 g4@2 b4@2 g4 f#4] [a#4@2 g4 f#4@3 e4 c#4]>",
  G: `<
    [d4 a4 d5 d5 a4 d5 a5 d5]
    [a4 e5 a5 a5 e5 a5 e6 a5]
    [g4 d5 g5 g5 d5 g5 d6 g5]
    [f#4 c#5 f#5 f#5 c#5 f#5 c#6 f#5]
  >`,
  A: 'I',
  B: 'G',
  H: `<
    [d5@2 c#5 b4 a#4 b4@3]
    [e5@2 d5 b4 g4@3 e4]
    [f#4 g4 a#4 b4 f#5@2 e5 d5]
    [c#5@2 b4 a#4 g4 f#4 e4 c#4]
  >`,
  V: 'I',
  T: `<
    [b3 f#4 b4 d5 f#4 b4 f#5 b4]
    [g4 d5 g5 g5 d5 g5 d6 g5]
    [e4 b4 e5 e5 b4 e5 b5 e5]
    [f#4 c#5 f#5 f#5 c#5 f#5 c#6 f#5]
  >`,
  C: "<[d5@2 c#5 b4 a#4 b4@3] [e5@2 d5 b4 g4@3 e4] [f#4 g4 a#4 b4 f#5@2 e5 d5] [c#5@2 b4 a#4 ~ ~ ~ ~]>",
  E: `<
    [b4@3 a#4 b4@2 f#4@2]
    [d5@2 c#5 b4 f#4@2 d4@2]
    [e4 f#4 g4@2 b4@2 g4 f#4]
    [a#4@2 g4 f#4@3 e4 c#4]
  >`,
  W: `<
    [g4 ~ ~ d5 ~ g5 ~ ~]
    [e4 ~@2 b4 ~@2 e5 ~@3 b4 ~@2 e5 ~@2]
    [d4 ~@2 a4 ~@2 d5 ~@3 a4 ~@3 a5 ~, ~@11 d5 ~@4]
    [f#4 ~@2 c#5 ~@2 f#5 ~@3 c#5 ~@5, ~@11 f#5 ~@4]
  >`,
  D: "<[b4 ~ b4 f#4] [g4@2 ~ ~ e4 d4@2 ~] [e4 g4 b4 g4] [a#4@2 g4 f#4@2 ~ e4 ~]>",
  D2: `<
    [b4@2 ~ a#4 b4@2 f#4@2]
    [g4@2 ~ f#4 e4 d4@2 ~]
    [e4 f#4 g4@2 b4@2 g4 f#4]
    [a#4@2 g4 f#4 ~ ~ ~ ~]
  >`,
  Z: 'H',
  C2: 'H',
  X: 'H',
})).s("ot_chip").n(4).gain(level(0.7637, {A: 1.85, C: 1.85, D: 0.45, D2: 0.4, E: 0.6, H: 1.4, I: 0.8, V: 0.7, X: 1.85})).pan(0.458).orbit(BUS.chip).postgain(1)

chipEcho: note(part({
  I: "<[~ b5 ~@7 b5 ~@3 f#5 ~@2] [~ g5 ~@9 d5 ~@4] [~@5 g5 ~@3 b5 ~@6] [~ a#5 ~@5 f#5 ~@8]>",
  A: `<
    [~ b5 ~@5 a#5 ~ b5 ~@3 f#5 ~@2]
    [~ g5 ~@5 f#5 ~@3 d5 ~@4]
    [~ e5 ~@3 g5 ~@3 b5 ~@3 g5 ~@2]
    [~ a#5 ~@5 f#5 ~@5 e5 ~@2]
  >`,
  H: "<[~ d6 ~@9 b5 ~@4] [~ e6 ~@7 g5 ~@6] [~@9 f#6 ~@6] [~ c#6 ~@14]>",
  V: 'I',
  T: `<
    [~ b4 ~@5 d6 ~@5 f#6 ~@2]
    [~ g5 ~@5 g6 ~@5 d7 ~@2]
    [~ e5 ~@5 e6 ~@5 b6 ~@2]
    [~ f#5 ~@5 f#6 ~@5 c#7 ~@2]
  >`,
  C: `<
    [~ d6 ~@5 b5 ~@3 b5 ~@4]
    [~ e6 ~@5 b5 ~ g5 ~@6]
    [~ f#5 ~@5 b5 ~ f#6 ~@3 e6 ~@2]
    [~ c#6 ~@5 a#5 ~@8]
  >`,
  Z: 'H',
  C2: `<
    [~ d6 ~@5 b5 ~@3 b5 ~@4]
    [~ e6 ~@5 b5 ~ g5 ~@6]
    [~ f#5 ~@5 b5 ~ f#6 ~@3 e6 ~@2]
    [~ c#6 ~@5 a#5 ~@5 e5 ~@2]
  >`,
  X: 'H',
})).s("ot_chip").n(4).gain(level(0.4525, {H: 0.75, T: 0.55, V: 0.75, Z: 0.5})).pan(0.659).orbit(BUS.chip).postgain(1)

chipLow: note(part({
  C: "<[d4 c#4 a#3 ~] [e4 d4 g3 ~] [f#3 a#3 f#4 e4] [c#4 b3 ~ ~]>",
  C2: "<[d4 c#4 a#3 ~] [e4 d4 g3 ~] [f#3 a#3 f#4 e4] [c#4 b3 g3 e3]>",
  X: 'C2',
})).s("ot_chip").n(4).gain(level(0.6505)).pan(0.604).orbit(BUS.chip).postgain(1)

chipArp: note(part({
  B: `<
    [~ d4 ~ a4 ~ d5 ~ a4 ~ d4 ~ d5 ~ a4 ~ d4]
    [~ e5 ~ a5 ~ e5 ~ a4 ~ a5 ~ e5 ~ a4 ~ a4]
    [~ g5 ~ d5 ~ g4 ~ g5 ~ d5 ~ g4 ~ g4 ~ d5]
    [~ c#5 ~ f#4 ~ f#5 ~ c#5 ~ f#4 ~ f#4 ~ c#5 ~ f#5]
  >`,
  T: `<
    [~ b3 ~ f#4 ~ b4 ~ f#4 ~ b3 ~ b4 ~ f#4 ~ b3]
    [~ d5 ~ g5 ~ d5 ~ g4 ~ g5 ~ d5 ~ g4 ~ g4]
    [~ e5 ~ b4 ~ e4 ~ e5 ~ b4 ~ e4 ~ e4 ~ b4]
    [~ c#5 ~ f#4 ~ f#5 ~ c#5 ~ f#4 ~ f#4 ~ c#5 ~ f#5]
  >`,
})).s("ot_chip").n(4).gain(level(0.24)).orbit(BUS.chip).postgain(1)

theremin: legato(note(part({
  I: "<[b4@3 a#4 b4@2 f#4@2] [g4@3 f#4 e4 d4@3] [e4 f#4 g4@2 b4@2 g4 f#4] [a#4@2 g4 f#4@3 e4 c#4]>",
  V: "<[~@3 a#4 b4@3 ~] [g4@3 f#4 ~@4] [e4 f#4 g4@2 b4@3 ~] [a#4@2 g4 f#4@3 ~@2]>",
  E: "<[b4@3 a#4 b4@2 f#4@2] [d5@2 c#5 b4 f#4@2 d4@2] [e4 f#4 g4@2 b4@2 g4 f#4] [a#4@2 g4 f#4@3 e4 c#4]>",
  C: "<[d5@3 ~ b4@3 ~] [e5@2 ~@2 g4@3 ~] [f#4@2 ~ b4 f#5@3 ~] [c#5@2 b4 a#4@3 ~@2]>",
  D2: "<[b4@3 ~@5] [~@4 e4 d4@3] [e4 f#4 g4@2 b4@4] [~@3 f#4@2 a#4@2 ~]>",
  C2: "<[d5@2 c#5 b4 a#4 b4@3] [~ ~ d5 b4 g4@3 e4] [f#4 g4 a#4 b4 f#5@2 e5 d5] [~ ~ b4 a#4 g4 f#4 e4 c#4]>",
  X: "<[d5@3 c#5 b4@4] [e5@3 d5 b4@3 ~] [f#4 g4 a#4 b4 f#5@3 ~] [c#5@2 b4 a#4@3 ~@2]>",
}))).s("ot_theremin").accent(only(['D2', 'X'])).gain(level(0.62, {I: 1.15, D2: 1.2, V: 1.05})).pan(0.5).orbit(BUS.lead).postgain(1)

lead: note(part({
  A: "<[~ ~ b5 f#5] [~ ~ ~ ~ e5 d5@3] [~ ~ ~ ~ b5@2 g5 f#5] [a#5@2 g5 f#5@3 e5 c#5]>",
  B: "<~ [~ ~ ~ ~ e5 d5@3] ~ [a#5@2 g5 f#5@3 e5 c#5]>",
  H: `<
    [d6@6 c#7 c#6@2 b5@3 a#6 a#5@2 b5@9]
    [e6@6 d7 d6@2 b5@3 g5@9 e5@3]
    [f#6 f#5@2 g5@3 a#6 a#5@2 b5@3 f#6@6 e7 e6@2 d6@3]
    [c#6@6 b6 b5@2 a#5@3 g6 g5@2 f#5@3 e6 e5@2 c#5@3]
  >`,
  V: 'B',
  T: `<
    [b5 b4@2 f#5@3 b6 b5@2 f#5@3 b6 b5@2 c#6@3 b6 b5@2 f#5@3]
    [~@6 g7 g6@2 d6@3 g7 g6@2 a6@3 g7 g6@2 d6@3]
    [e6 e5@2 b5@3 e7 e6@2 b5@3 e7 e6@2 f#6@3 e7 e6@2 b5@3]
    [~@6 f#7 f#6@2 c#6@3 f#7 f#6@2 g#6@3 f#7 f#6@2 c#6@3]
  >`,
  C: "<[d6@2 c#6 b5 a#5 b5@3] [~ ~ d6 b5 g5@3 e5] [f#5 g5 a#5 b5 f#6@2 e6 d6] [~ ~ b5 a#5 ~ ~ ~ ~]>",
  Z: 'H',
  C2: `<
    [d6@2 c#6 b5 a#5 b5@3]
    [~ ~ d6 b5 g5@3 e5]
    [f#5 g5 a#5 b5 f#6@2 e6 d6]
    [~ ~ b5 a#5 g5 f#5 e5 c#5]
  >`,
  X: `<
    [d6@2 c#6 b5 a#5 b5@3]
    [e6@2 d6 b5 g5@3 e5]
    [f#5 g5 a#5 b5 f#6@2 e6 d6]
    [c#6@2 b5 a#5 g5 f#5 e5 c#5]
  >`,
})).s("ot_voice").n(4).glide(part({
  A: "<[~ ~ -5 5] [~ ~ ~ ~ 2 2@3] [~ ~ ~ ~ -8@2 4 1] [-4@2 3 1@3 2 3]>",
  B: "<~ [~ ~ ~ ~ -3 2@3] ~ [-8@2 3 1@3 2 3]>",
  H: `<
    [-8@6 -8 8@2 2@3 -8 8@2 -1@9]
    [-5@6 -8 8@2 3@3 4@9 3@3]
    [-8 8@2 -1@3 -8 8@2 -1@3 -7@6 -8 8@2 2@3]
    [1@6 -8 8@2 1@3 -8 8@2 1@3 -8 8@2 3@3]
  >`,
  V: 'B',
  T: `<
    [-8 8@2 -7@3 -8 8@2 5@3 -8 8@2 -2@3 -8 8@2 5@3]
    [~@6 -8 8@2 5@3 -8 8@2 -2@3 -8 8@2 5@3]
    [-2 8@2 -7@3 -8 8@2 5@3 -8 8@2 -2@3 -8 8@2 5@3]
    [~@6 -8 8@2 5@3 -8 8@2 -2@3 -8 8@2 5@3]
  >`,
  C: "<[-1@2 1 2 1 -1@3] [~ ~ -3 3 4@3 3] [-2 -1 -3 -1 -7@2 2 2] [~ ~ 3 1 ~ ~ ~ ~]>",
  Z: 'H',
  C2: "<[-8@2 1 2 1 -1@3] [~ ~ -3 3 4@3 3] [-2 -1 -3 -1 -7@2 2 2] [~ ~ 3 1 3 1 2 3]>",
  X: "<[-8@2 1 2 1 -1@3] [-5@2 2 3 4@3 3] [-2 -1 -3 -1 -7@2 2 2] [1@2 2 1 3 1 2 3]>",
})).accent(part({
  A: "<[~ ~ 1 1] [~ ~ ~ ~ 0 1@3] [~ ~ ~ ~ 1@2 1 0] [1@2 0 1@3 1 0]>",
  B: "<~ [~ ~ ~ ~ 0 1@3] ~ [1@2 0 1@3 1 0]>",
  H: `<
    [1@6 0 0@2 0@3 0 0@2 1@9]
    [1@6 0 0@2 0@3 1@9 0@3]
    [0 0@2 0@3 0 0@2 0@3 1@6 0 0@2 0@3]
    [1@6 0 0@2 0@3 0 0@2 0@3 0 0@2 0@3]
  >`,
  V: 'B',
  T: "<[0 0@2 0@3 0 0@2 0@3 0 0@2 0@3 0 0@2 0@3] [~@6 0 0@2 0@3 0 0@2 0@3 0 0@2 0@3]>",
  C: "<[1@2 0 0 0 1@3] [~ ~ 0 0 1@3 0] [0 0 0 0 1@2 1 0] [~ ~ 0 0 ~ ~ ~ ~]>",
  Z: 'H',
  C2: "<[1@2 0 0 0 1@3] [~ ~ 0 0 1@3 0] [0 0 0 0 1@2 1 0] [~ ~ 0 0 0 0 1 0]>",
  X: "<[1@2 0 0 0 1@3] [1@2 0 0 1@3 0] [0 0 0 0 1@2 1 0] [1@2 0 0 0 0 1 0]>",
})).gain(level(1, {A: 0.8, B: 0.8, C: 0.55, C2: 0.55, V: 0.8, X: 0.6, Z: 0.15})).velocity("[1 1 1 1 0.8 1 1 1 1 1 1 1 0.7 1 1 1]").orbit(BUS.lead).postgain(1)

scream: note(part({
  B: "<~ [~ ~ ~ ~ ~ d6 ~ ~] ~ [a#6 ~ ~ f#6 ~ ~ e6 ~]>",
  H: "<[d7 ~ ~ b6 ~ b6 ~ ~] [e7 ~ ~ b6 ~ ~ ~ ~] [~ ~ ~ b6 ~ ~ ~ ~] [c#7 ~ ~ a#6 ~ f#6 ~ ~]>",
  T: "<[~ ~ ~ f#6 ~ c#7 ~ ~] [~ ~ ~ d7 ~ a7 ~ ~] [~ ~ ~ b6 ~ f#7 ~ ~] [~ ~ ~ c#7 ~ g#7 ~ ~]>",
  C: "<[d7 ~ ~ b6 ~ b6 ~ ~] [~ ~ ~ b6 ~ ~ ~ ~] [f#6 ~ ~ b6 ~ ~ e7 ~] [~ ~ ~ a#6 ~ ~ ~ ~]>",
  Z: 'H',
  C2: "<[d7 ~ ~ b6 ~ b6 ~ ~] [~ ~ ~ b6 ~ ~ ~ ~] [f#6 ~ ~ b6 ~ ~ e7 ~] [~ ~ ~ a#6 ~ f#6 e6 ~]>",
})).s("ot_voice").n(4).glide(-7).accent(1).gain(level(1.188, {Z: 0.15})).pan(0.638).orbit(BUS.scream).postgain(1)

organ: note(part({
  I: `<
    [[b2,f#3,b3], b4 ~ b4 f#4]
    [[g4,g3,d4], ~ e4]
    [[e4,e3,b3], ~ g4 b4 g4]
    [[f#3,c#4,f#4], a#4 g4 ~ e4]
  >`,
  G: `<
    [[d3,a3,d4], d5 a4 f4 d4]
    [[a4,a3,e4], ~ a5]
    [[g3,d4,g4], d5 g5 a#5 a5]
    [[f#3,c#4,f#4], f#5 c#5]
  >`,
  A: "<[[b2,f#3,b3], ~ ~ b4 f#4] [[g3,d4,g4], ~ e4] [[e3,b3,e4], ~ ~ b4 g4] [[f#3,c#4,f#4], ~ ~ ~ e4]>",
  B: 'G',
  H: `<
    [[g3,d4,g4], d5 c#5 a#4 ~]
    [[e3,b3,e4], e5 d5 g4 ~]
    [[b2,f#3,b3], f#4 a#4 f#5 e5]
    [[f#3,c#4,f#4], c#5 b4 g4 e4]
  >`,
  V: 'I',
  T: `<
    [[b2,f#3,b3], b4 f#4 d4 b3]
    [[g4,g3,d4], ~ g5]
    [[e3,b3,e4], b4 e5 g5 f#5]
    [[f#3,c#4,f#4], f#5 c#5]
  >`,
  C: `<
    [[g3,d4,g4], d5 c#5 a#4 ~]
    [[e3,b3,e4], e5 d5 g4 ~]
    [[b2,f#3,b3], f#4 a#4 f#5 e5]
    [[f#3,c#4,f#4], c#5 b4 ~ ~]
  >`,
  Z: 'H',
  C2: 'H',
  X: "<[[g3,d4,g4], ~ a#4] [[e3,b3,e4], ~ g4] [[b2,f#3,b3], ~ ~ f#5 e5] [[f#3,c#4,f#4], ~ ~ g4 e4]>",
})).s("ot_guest4").gain(level(0.4653, {B: 2.75, C: 1.3, C2: 1.6, G: 2.75, H: 1.2, I: 1.6, T: 2.75, V: 2.75, Z: 0.8})).velocity("[0.7 1 1 1 1.1 1 1 1 1.1 1 1 1 1.1 1 1 1]").pan(0.561).orbit(BUS.guest).postgain(1)

clean: note(part({
  I: `<
    [b2 ~@2 f#3 ~@2 b3 ~ d4 ~@3 f#4 ~ f#3 ~]
    [g3 ~@2 d4 ~@2 g4 ~ b4 ~@3 d5 ~ d4 ~]
    [e3 ~@2 b3 ~@2 e4 ~ g4 ~@3 b4 ~ b3 ~]
    [f#3 ~@2 c#4 ~@2 f#4 ~ a#4 ~@3 c#5 ~ c#4 ~]
  >`,
  G: `<
    [d3 ~@2 a3 ~@2 d4 ~ f#4 ~@3 a4 ~ a3 ~]
    [a3 ~@8 e4 ~@8 a4 ~@5 [c#5,e5] ~@3 g#5 ~@4 b5 ~@2 e5 ~ e5 ~@3 e4 ~@5]
    [g3 ~@2 d4 ~@2 g4 ~ b4 ~@3 d5 ~ d4 ~]
    [f#3 ~@8 c#4 ~@8 f#4 ~@5 [a#4,c#5] ~@3 f5 ~@4 g#5 ~@2 c#5 ~ c#5 ~@3 c#4 ~@5]
  >`,
  A: 'I',
  B: `<
    [d3 ~@2 a3 ~@2 d4 ~ f#4 ~@3 a4 ~ a3 ~]
    [a3 ~@2 e4 ~@2 a4 ~ c#5 ~@3 e5 ~ e4 ~]
    [g3 ~@2 d4 ~@2 g4 ~ b4 ~@3 d5 ~ d4 ~]
    [f#3 ~@2 c#4 ~@2 f#4 ~ a#4 ~@3 c#5 ~ c#4 ~]
  >`,
  H: `<
    [g3 ~@2 d4 ~@2 g4 ~ b4 ~@3 d5 ~ d4 ~]
    [e3 ~@2 b3 ~@2 e4 ~ g4 ~@3 b4 ~ b3 ~]
    [b2 ~@2 f#3 ~@2 b3 ~ d4 ~@3 f#4 ~ f#3 ~]
    [f#3 ~@2 c#4 ~@2 f#4 ~ a#4 ~@3 c#5 ~ c#4 ~]
  >`,
  V: 'I',
  T: 'I',
  C: `<
    [g3 ~@2 d4 ~@2 g4 ~ b4 ~@3 d5 ~ d4 ~]
    [e3 ~@2 b3 ~@2 e4 ~ g4 ~@3 b4 ~ b3 ~]
    [b2 ~@2 f#3 ~@2 b3 ~ d4 ~@3 f#4 ~ f#3 ~]
    [f#3 ~@2 c#4 ~@2 f#4 ~@9]
  >`,
  E: `<
    [g3 ~@2 d4 ~@2 g4 ~ b4 ~@2 g4 ~@2 d4 ~]
    [d3 ~@2 a3 ~@2 d4 ~ f#4 ~@2 d4 ~@2 a3 ~]
    [e3 ~@2 b3 ~@2 e4 ~ g4 ~@2 e4 ~@2 b3 ~]
    [f#3 ~@2 c#4 ~@2 f#4 ~ a#4 ~@2 f#4 ~@2 c#4 ~]
  >`,
  Z: 'H',
  C2: 'H',
  X: 'H',
})).s("ot_clean").n(irand(3)).gain(level(0.54, {E: 2, G: 2.75, I: 2.75, Z: 0.65})).velocity("[1.25 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1]").orbit(BUS.clean).postgain(1)

pad: note(part({
  I: "<[[f#3,d4,b3]] [[d4,b4,g4]] [[b3,g4,e4]] [[c#4,a#4,f#4]]>",
  G: "<[[a3,f#4,d4]] [[e4,c#5,a4]] [[d4,b4,g4]] [[c#4,a#4,f#4]]>",
  A: 'I',
  B: 'G',
  H: "<[[d4,b4,g4]] [[b3,g4,e4]] [[f#3,d4,b3]] [[c#4,a#4,f#4]]>",
  V: 'I',
  T: 'I',
  C: 'H',
  Z: 'H',
  X: 'H',
})).s("ot_pad").gain(level(0.1754, {Z: 0.65})).pan(0.573).orbit(BUS.clean).postgain(1)

rhodes: note(part({
  E: `<
    [b4*2, ~ ~ ~ a#4@2 ~ f#4@2]
    [d5@2 ~ b4@2 ~ d4@2, ~ c#5 f#4 ~]
    [e4 g4 ~ g4, ~ f#4@2 ~ b4@2 ~ f#4]
    [a#4@2 ~ f#4@4 c#4, ~ g4 ~ e4]
  >`,
  D2: `<
    [b3*2, ~ ~ ~ a#3 ~ ~ f#3@2]
    [g3 e3, ~ ~ ~ f#3 ~ d3@3]
    [e3 g3 ~ g3, ~ f#3 ~ ~ b3@2 ~ f#3]
    [a#3@2 ~ f#3 ~ ~ ~ ~, ~ g3 ~ ~]
  >`,
  C2: `<
    [d5@2 ~ b4 ~ b4@3, ~ c#5 a#4 ~]
    [e5@2 ~ b4 ~ ~ ~ e4, ~ d5 g4@2]
    [f#4 ~ a#4 ~ f#5@2 ~ d5, ~ g4 ~ b4 ~ ~ e5 ~]
    [c#5@2 ~ a#4 ~ f#4 ~ c#4, ~ b4 g4 e4]
  >`,
})).s("ot_rhodes").gain(level(0.539, {D2: 0.6, E: 1.55})).orbit(BUS.clean).postgain(1)

horns: note(part({
  E: `<
    [b3*2, ~ ~ ~ a#3 ~ ~ f#3@2]
    [d4@2 ~ b3 ~ ~ d3@2, ~ c#4 f#3 ~]
    [e3 g3 ~ g3, ~ f#3 ~ ~ b3@2 ~ f#3]
    [a#3@2 ~ f#3@3 ~ c#3, ~ g3 ~ e3]
  >`,
  D: "<[b3*2, ~ ~ ~ f#3] [g3 e3] [e3 g3 ~ g3, ~ b3] [a#3 ~ ~ e3, ~ g3 ~ ~]>",
  D2: "<[b3*2, ~ ~ ~ f#3] [g3 e3] [e3 g3 ~ g3, ~ b3] [a#3, ~ g3 ~ ~]>",
  Z: `<
    [d4@2 ~ b3 ~ b3@3, ~ c#4 a#3 ~]
    [e4@2 ~ b3 ~ ~ ~ e3, ~ d4 g3@2]
    [f#3 ~ a#3 ~ f#4@2 ~ d4, ~ g3 ~ b3 ~ ~ e4 ~]
    [c#4@2 ~ a#3 ~ f#3 ~ c#3, ~ b3 g3 e3]
  >`,
  C2: 'Z',
})).s("ot_horns").gain(level(0.62, {D: 0.4, E: 1.1, Z: 0.45})).orbit(BUS.clean).postgain(1)

leadGuitar: note(part({
  I: "<~!2 [~@9 b4@3 d5:1@4] ~>",
  G: "<~!3 [~ ~ ~ ~ f#5:1@2 e5 a#4]>",
  A: "<~!2 [~@10 b4@3 d5@3] f#5:1>",
  B: "<~!2 [~@11 g4 b4 d5 g5@2] ~>",
  H: "<~!2 [~ ~ ~ ~ f#5:1@2 e5 d5] ~>",
  V: "<~!3 [~ ~ ~ ~ ~ a#4 b4:1@2]>",
  T: "<~!3 [~@11 f#4 a#4 c#5 f#5@2]>",
  C: "<~!2 [~@10 b4@3 d5@3] [f#5:1@5 ~ e5@2 c#5@3 a#4 ~@2 f#4@2]>",
  E: "<g4:1 ~ [~@10 b4@3 e5:1@3] ~>",
  W: `<
    [g4:1@3 b4@2 d5:1@3]
    [e5:1@6 b4@4 g4@3 b4@3]
    [d5:1@3 f#5@3 a5@4 f#5@4 d5@2]
    [c#5:1@3 a#4@3 f#4@2 ~@8]
  >`,
  D: "<[~@10 b4@2 ~ d5@3] [f#5:1@14 ~@4 e5@5 ~@2 d5@7 ~@16] [~ ~ ~ b4:1] [~ ~ ~ ~ f#4 a#4 c#5:1 ~]>",
  D2: `<
    [~@18 b4@5 ~@2 d5@7 ~ f#5:1@12 ~@3]
    [~ ~ e5 d5 b4:1@2 ~ ~]
    [~@10 b4:1@3 d5@3]
    [f#5:1@18 e5@5 ~ b4 ~ d5 f#5 b5 ~ a#5 ~ f#5 e5 d5 ~ b4 ~ a#4 f#4 e4 ~@7]
  >`,
  Z: `<
    [d5:1@2 c#5 b4 a#4 b4:1@3]
    [e5:1@12 d5@6 b4@6 g4 ~ b4 e5 g5 ~ b5 ~ g5 e5 b4 ~ g4 ~ e4 g4 b4 ~ e5 ~ g5 e5 b4 ~]
    [f#4:1 g4 a#4 b4 f#5:1@2 e5 d5]
    [c#5:1@2 b4 a#4 b4:1@4]
  >`,
  B2: "<~!2 [~ ~ ~ ~ g5 f#5 d5:1 ~] ~>",
  C2: 'A',
  X: "<~!2 [~ ~ ~ ~ f#5 e5 d5:1@2] [~ ~ ~ c#5 a#4 b4:1@3]>",
})).s("ot_lead").gain(level(0.79, {A: 0.75, B: 0.75, C: 0.75, D: 0.9, E: 0.9, G: 0.65, H: 0.75, I: 0.7, T: 0.75, V: 0.85, X: 0.75})).velocity("[1.15 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1]").orbit(BUS.feature).postgain(1)

riff: note(part({
  I: `<
    [b0@6 b0@2 b0@5 b0@3]
    [g1@6 g1@2 g1@5 g1@3]
    [e1@6 e1@2 e1@5 e1@3]
    [f#1@4 f#1@3 f#1 f#1@3 f#1@2 f#1 f#1@2]
  >`,
  G: "<d1*2 a1*2 g1*2 f#1*2>",
  A: `<
    [b0@4 b0@2 b0@2 b0@4 b0 b0@3]
    [g1@4 g1 g1@4 g1@3 g1@2 g1@2]
    [e1 e1@2 e1 e1 e1@2 e1]
    [f#1@4 f#1@3 f#1 f#1@3 f#1@2 f#1 f#1@2]
  >`,
  B: `<
    [d1@4 d1 d1@4 d1@3 d1@2 d1@2]
    [a1 a1@2 a1 a1 a1@2 a1]
    [g1@4 g1@3 g1 g1@3 g1@2 g1 g1@2]
    [f#1@4 f#1@2 f#1@2 f#1@4 f#1 f#1@3]
  >`,
  H: `<
    [g1@4 g1@2 g1@2 g1@4 g1 g1@3]
    [e1@4 e1 e1@4 e1@3 e1@2 e1@2]
    [b0 b0@2 b0 b0 b0@2 b0]
    [f#1@4 f#1@3 f#1 f#1@3 f#1@2 f#1 f#1@2]
  >`,
  V: 'A',
  T: `<
    [b0 b0 b0 f#1 b0 b0 b0 f#1]
    [g1 g1 g1 d2 g1 g1 g1 d2]
    [e1 e1 e1 b1 e1 e1 e1 b1]
    [f#1 f#1 f#1 c#2 f#1 f#1 f#1 c#2]
  >`,
  C: `<
    [g1@6 g1@2 g1@3 g1 g1@2 g1@2]
    [e1@3 e1@3 e1 e1 e1@4 e1@2 e1@2]
    [b0@3 b0@3 b0@2 b0@3 b0@3 b0@2]
    [f#1@2 f#1 f#1 f#1@2 f#1@5 f#1@5]
  >`,
  Z: 'H',
  C2: `<
    [g1@6 g1@2 g1@3 g1 g1@2 g1@2]
    [e1@3 e1@3 e1 e1 e1@4 e1@2 e1@2]
    [b0@3 b0@3 b0@2 b0@3 b0@3 b0@2]
    [f#1@2 f#1 f#1 f#1@2 f#1@2 f#1@3 f#1@3 f#1 f#1]
  >`,
  X: 'C2',
})).s("ot_palm").withHap(mute(1.67)).gain(level(1.273, {G: 0.2, T: 1.1})).velocity("[1.15 1 1 1]*4").layer((x) => x.n(irand(3)).pan(0.143), (x) => x.n(irand(3).add(1).mod(3)).pan(0.857).nudge(.003)).layer((x) => x.orbit(BUS.guitar), (x) => x.orbit(BUS.pulse).mul(gain(0.324))).postgain(1)

ring: note(part({
  G: "<d1 a1 g1 f#1>",
  C: "<g1 [~ e1] b0 [~ f#1]>",
  E: "<g1 [d1@5 d1@3] e1*2 f#1*2>",
  W: "<[g1@3 g1@2 g1@3] ~!3>",
  X: 'C',
})).s("ot_ring").withHap(mute(7)).gain(level(1.245, {E: 0.65, G: 0.25, W: 1.15})).layer((x) => x.n(irand(3)).pan(0.133), (x) => x.n(irand(3).add(1).mod(3)).pan(0.867).nudge(.003)).layer((x) => x.orbit(BUS.guitar), (x) => x.orbit(BUS.pulse).mul(gain(0.0577))).postgain(1)

edge: note(part({
  I: `<
    [~ b0 ~@7 b0 ~@4 b0 ~]
    [~ g1 ~@7 g1 ~@4 g1 ~]
    [~ e1 ~@7 e1 ~@4 e1 ~]
    [~ f#1 ~@3 f#1 ~@3 f#1 ~@6]
  >`,
  A: `<
    [~ b0 ~@7 b0 ~@4 b0 ~]
    [~ g1 ~@4 g1 ~@3 g1 ~@5]
    [~@3 e1 ~@7 e1 ~@4]
    [~ f#1 ~@3 f#1 ~@3 f#1 ~@6]
  >`,
  B: `<
    [d2 d1 ~@2 d2 ~ d1 ~@3 d1 ~ d2 ~ d2 ~]
    [f#2 ~ f#2 a1 ~@2 f#2 ~ f#2 ~ f#2 a1 ~@2 f#2 ~]
    [f#2 g1 ~@2 f#2 g1 ~@2 f#2 g1 ~@4 f#2 ~]
    [f#2 f#1 ~@2 f#2 ~ f#2 ~ f#2 f#1 ~@2 f#2 ~ f#1 ~]
  >`,
  H: `<
    [f#2 g1 ~@2 f#2 ~ f#2 ~ f#2 g1 ~@2 f#2 ~ g1 ~]
    [e2 e1 ~@2 e2 ~ e1 ~@3 e1 ~ e2 ~ e2 ~]
    [b1 ~ b1 b0 ~@2 b1 ~ b1 ~ b1 b0 ~@2 b1 ~]
    [f#2 f#1 ~@2 f#2 f#1 ~@2 f#2 f#1 ~@4 f#2 ~]
  >`,
  V: 'A',
  T: "<[b1 b1 b1 f#2 b1 b1 b1 f#2] f#2*8 [e2 e2 e2 f#2 e2 e2 e2 f#2] f#2*8>",
  C: "<[~@9 g1 ~@6] [~ e1 ~@2 e1 ~@11] [~@4 b0 ~@4 b0 ~@2 b0 ~@3] ~>",
  W: "<[g1@2 ~ g1@2 g1@2 ~] ~!3>",
  Z: 'H',
  C2: "<[~@9 g1 ~@6] [~ e1 ~@2 e1 ~@11] [~@4 b0 ~@4 b0 ~@2 b0 ~@3] [~ ~ ~ f#1]>",
  X: `<
    [f#2 ~@5 f#2 ~ f#2 g1 ~@2 f#2 ~ f#2 ~]
    [e2 e1 ~@2 e1 ~ e2 ~ e2 ~@3 e2 ~ e2 ~]
    [b1 ~@3 b0 ~ b1 ~ b1 b0 ~@2 b0 ~ b1 ~]
    [f#2 f#2 f#2 f#2 f#2 ~ f#1 f#2]
  >`,
})).s("ot_palm").gain(level(0.8061, {A: 1.3, C: 1.3, I: 1.3, V: 1.3, W: 1.4})).velocity("[0.9 1.2 0.9 1.2 0.9 1.2 0.9 1 0.9 0.9 0.9 1.2 0.9 1 0.9 1]").layer((x) => x.n(irand(3)).pan(0.141), (x) => x.n(irand(3).add(1).mod(3)).pan(0.859).nudge(.003)).orbit(BUS.edge).postgain(1)

chug: note(part({
  W: `<
    ~
    [e1@5 ~@4 e1 e1@4 ~@4 e1@5 ~@7 e1@4 ~@5 e1 e1@4 ~@4]
    [d1@5 ~@4 d1 d1@4 ~@4 d1@5 ~@7 d1@3 d1 d1@4 ~@4 d1@4 ~@2]
    [f#1@5 ~@4 f#1 f#1@4 ~@4 f#1@5 ~@7 f#1@3 f#1 f#1@4 ~@10]
  >`,
  D: `<
    [b0@5 ~@4 b0 b0@4 ~@4 b0@5 ~@7 b0@3 b0 b0@2 ~@6 b0@4 ~@2]
    [b0@5 ~@4 b0 b0@4 ~@4 b0@5 ~@7 b0@4 ~@5 d1 d1@4 ~@4]
    [b0@5 ~@4 b0 b0@4 ~@4 b0@5 ~@7 b0@3 b0 b0@2 ~@6 b0@4 ~@2]
    [b0@5 ~@4 b0 b0@4 ~@4 b0@5 ~@7 b0@3 b0 b0@2 ~@6 c1@4 ~@2]
  >`,
  D2: `<
    [b0@5 ~@4 b0 b0@4 ~@4 b0@5 ~@7 b0@3 b0 b0@2 ~@6 b0@4 ~@2]
    [b0@5 ~@4 b0 b0@4 ~@4 b0@5 ~@7 b0@4 ~@5 d1 d1@4 ~@4]
    [b0@5 ~@4 b0 b0@4 ~@4 b0@5 ~@7 b0@3 b0 b0@2 ~@6 b0@4 ~@2]
    [b0@5 ~@4 b0 b0@4 ~@4 b0@5 ~@25]
  >`,
})).s("ot_dead").gain(level(1.669)).layer((x) => x.n(irand(6)).pan(0.158), (x) => x.n(irand(6).add(2).mod(6)).pan(0.842).nudge(.003)).layer((x) => x.orbit(BUS.guitar), (x) => x.orbit(BUS.pulse).mul(gain(0.415)), (x) => x.orbit(BUS.edge).mul(gain(0.575))).postgain(1)

bass: note(part({
  I: `<
    [b0@6 b0@2 b0@5 b0@3]
    [g1@6 g1@2 g1@5 g1@3]
    [e1@6 e1@2 e1@5 e1@3]
    [f#1@4 f#1@3 f#1 f#1@3 f#1@2 f#1 f#1@2]
  >`,
  G: "<d1*2 a1*2 g1*2 f#1*2>",
  A: `<
    [b0@4 b0@2 b0@2 b0@4 b0 b0@3]
    [g1@4 g1 g1@4 g1@3 g1@2 g1@2]
    [e1 e1@2 e1 e1 e1@2 e1]
    [f#1@4 f#1@3 f#1 f#1@3 f#1@2 f#1 f#1@2]
  >`,
  B: `<
    [d1@4 d1 d1@4 d1@3 d1@2 d1@2]
    [a1 a1@2 a1 a1 a1@2 a1]
    [g1@4 g1@3 g1 g1@3 g1@2 g1 g1@2]
    [f#1@4 f#1@2 f#1@2 f#1@4 f#1 f#1@3]
  >`,
  H: `<
    [g1@4 g1@2 g1@2 g1@4 g1 g1@3]
    [e1@4 e1 e1@4 e1@3 e1@2 e1@2]
    [b0 b0@2 b0 b0 b0@2 b0]
    [f#1@4 f#1@3 f#1 f#1@3 f#1@2 f#1 f#1@2]
  >`,
  V: 'A',
  T: `<
    [b0 b0 b0 f#1 b0 b0 b0 f#1]
    [g1 g1 g1 d2 g1 g1 g1 d2]
    [e1 e1 e1 b1 e1 e1 e1 b1]
    [f#1 f#1 f#1 c#2 f#1 f#1 f#1 c#2]
  >`,
  C: `<
    [g1@6 g1@2 g1@3 g1 g1@2 g1@2]
    [e1@3 e1@3 e1 e1 e1@4 e1@2 e1@2]
    [b0@3 b0@3 b0@2 b0@3 b0@3 b0@2]
    [f#1@2 f#1 f#1 f#1@2 f#1@2 f#1@3 f#1 ~@4]
  >`,
  E: "<g1*2 d1*2 e1*2 f#1*2>",
  W: `<
    [g1@2 ~ g1@2 g1@2 ~]
    [e1@2 ~ e1 ~@2 e1@2 ~@2 e1 ~@2 e1 ~@2]
    [d1@2 ~ d1 ~@2 d1@2 ~@2 d1 d1 ~@2 d1 ~]
    [f#1@2 ~ f#1 ~@2 f#1@2 ~@2 f#1 f#1 ~@4]
  >`,
  D: `<
    [b0@2 ~ b0 ~@2 b0@2 ~@2 b0 ~@3 b0 ~, ~@11 b0 ~@4]
    [b0@2 ~ b0 ~@2 b0@2 ~@2 b0 ~@2 d1 ~@2]
    [b0@2 ~ b0 ~@2 b0@2 ~@2 b0 ~@3 b0 ~, ~@11 b0 ~@4]
    [b0@2 ~ b0 ~@2 b0@2 ~@2 b0 ~@3 c1 ~, ~@11 b0 ~@4]
  >`,
  D2: `<
    [b0@2 ~ b0 ~@2 b0@2 ~@2 b0 ~@3 b0 ~, ~@11 b0 ~@4]
    [b0@2 ~ b0 ~@2 b0@2 ~@2 b0 ~@2 d1 ~@2]
    [b0@2 ~ b0 ~@2 b0@2 ~@2 b0 ~@3 b0 ~, ~@11 b0 ~@4]
    [b0@2 ~ b0 ~@2 b0@2 ~@8]
  >`,
  Z: 'H',
  C2: `<
    [g1@6 g1@2 g1@3 g1 g1@2 g1@2]
    [e1@3 e1@3 e1 e1 e1@4 e1@2 e1@2]
    [b0@3 b0@3 b0@2 b0@3 b0@3 b0@2]
    [f#1@2 f#1 f#1 f#1@2 f#1@2 f#1@3 f#1@3 f#1 f#1]
  >`,
  X: 'C2',
})).s("ot_bass").gain(level(0.9, {D: 1.35, E: 0.9, G: 0.3, T: 1.1, W: 1.35})).velocity("[1.15 1 1 1]*4").layer((x) => x.orbit(BUS.bass), (x) => x.orbit(BUS.pulse).mul(gain(0.708))).postgain(1)

drums: s(part({
  I: `<
    [ot_kick ~ ~ ot_kick [ot_snare,ot_kick] ~ ~ ~]!2
    [ot_kick ~@5 ot_kick ~ [ot_kick,ot_snare] ~@4 ot_kick ~@2]
    [ot_kick ~@3 ot_kick ~@2 ot_kick [ot_kick,ot_snare] ~@2 ot_kick ot_snare [ot_tomhi,ot_kick] [ot_tommid,ot_kick] ot_tomlow]
  >`,
  G: "<~!3 [ot_kick ~@7 [ot_kick,ot_snare] ~@3 ot_snare ot_tomhi ot_tommid ot_tomlow]>",
  A: `<
    [ot_kick ot_kick ot_kick ot_kick ot_kick ~ ot_kick ~ [ot_snare,ot_kick] ot_kick ot_kick ot_kick ot_kick ot_kick ~@2]
    [ot_kick ~@3 ot_kick ot_kick ~@2 ot_snare ot_kick ~@2 ot_kick ~ ot_kick ~]
    [ot_kick ot_kick ot_kick ot_kick ~@2 ot_kick ~ [ot_kick,ot_snare] ot_kick ot_kick ot_kick ~@2 ot_kick ~]
    [ot_kick ~@3 ot_kick ~@2 ot_kick [ot_kick,ot_snare] ~@2 ot_kick ot_snare [ot_tomhi,ot_kick] [ot_tommid,ot_kick] ot_tomlow]
  >`,
  B: `<
    [ot_kick ot_kick ot_kick ot_kick [ot_kick,ot_snare] ot_kick ot_kick ot_kick ot_kick ot_kick ot_kick ot_kick [ot_kick,ot_snare] ot_kick ot_kick ot_kick]
    [ot_kick [ot_kick,ot_snare] ot_kick [ot_snare,ot_kick] ot_kick [ot_snare,ot_kick] ot_kick [ot_snare,ot_kick] ot_kick [ot_snare,ot_kick] ot_kick [ot_snare,ot_kick] ot_kick [ot_kick,ot_snare] ot_kick [ot_snare,ot_kick]]
    [ot_kick ot_kick ot_kick ot_kick [ot_kick,ot_snare] ot_kick ot_kick ot_kick ot_kick ot_kick ot_kick ot_kick [ot_snare,ot_kick] ot_kick ot_kick ot_kick]
    [ot_kick [ot_snare,ot_kick] ot_kick [ot_kick,ot_snare] ot_kick [ot_kick,ot_snare] ot_kick [ot_snare,ot_kick] ot_kick [ot_snare,ot_kick] ot_kick [ot_kick,ot_snare] [ot_kick,ot_snare] [ot_snare,ot_tomhi,ot_kick] [ot_tommid,ot_kick] [ot_kick,ot_tomlow,ot_snare]]
  >`,
  H: `<
    [ot_kick ot_kick ot_kick ot_kick ot_kick ~ ot_kick ~ [ot_snare,ot_kick] ot_kick ot_kick ot_kick ot_kick ot_kick ~@2]
    [ot_kick ~@3 ot_kick ot_kick ~@2 ot_snare ot_kick ~@2 ot_kick ~ ot_kick ~]
    [ot_kick ot_kick ot_kick ot_kick ~@2 ot_kick ~ [ot_snare,ot_kick] ot_kick ot_kick ot_kick ~@2 ot_kick ~]
    [ot_kick ~@3 ot_kick ~@2 ot_kick [ot_snare,ot_kick] ~@2 ot_kick ot_snare [ot_kick,ot_tomhi] [ot_kick,ot_tommid] ot_tomlow]
  >`,
  V: `<
    [ot_kick ot_kick ot_kick ot_kick ot_kick ~ ot_kick ~ [ot_snare,ot_kick] ot_kick ot_kick ot_kick ot_kick ot_kick ~@2]
    [ot_kick ~@3 ot_kick ot_kick ~@2 ot_snare ot_kick ~@2 ot_kick ~ ot_kick ~]
    [ot_kick ot_kick ot_kick ot_kick ~@2 ot_kick ~ [ot_kick,ot_snare] ot_kick ot_kick ot_kick ~@2 ot_kick ~]
    [ot_kick ~@3 ot_kick ~@2 ot_kick [ot_snare,ot_kick] ~@2 ot_kick ot_snare [ot_tomhi,ot_kick] [ot_tommid,ot_kick] ot_tomlow]
  >`,
  T: `<
    [ot_kick ot_kick ot_kick ot_kick ot_kick ~ ot_kick ~ [ot_kick,ot_snare] ~ ot_kick ot_kick ot_kick ~ ot_kick ot_kick]
    [ot_kick ~@2 [ot_kick,ot_snare] ~@2 ot_kick ~@2 [ot_kick,ot_snare] ~@2 ot_kick ~@2 [ot_kick,ot_snare] ~@2 ot_kick ~@2 [ot_kick,ot_snare] ~@2 ot_kick ~@5 ot_kick ot_rimsnare ~@4 [ot_kick,ot_snare] ~@5 ot_kick ~@5]
    [ot_kick [ot_kick,ot_snare] ot_kick [ot_kick,ot_snare] ot_kick [ot_snare,ot_kick] ot_kick [ot_kick,ot_snare] ot_kick [ot_kick,ot_snare] ot_kick [ot_kick,ot_snare] [ot_kick,ot_snare] ~ ot_kick ot_kick]
    [ot_kick ~@9 ot_kick ~ ot_kick ~@5 ot_kick ~@5 [ot_kick,ot_snare] ~@5 ot_kick ~@2 ot_kick ~@2 [ot_snare,ot_kick] ~@2 ot_tomhi ~@2 [ot_kick,ot_tommid] ~@2 ot_tomlow ~@2]
  >`,
  C: `<
    [ot_kick ot_kick ot_kick ot_kick ~@2 ot_kick ~ [ot_kick,ot_snare] ot_kick ot_kick ot_kick ot_kick ~ ot_kick ~]
    [ot_kick ~@2 ot_kick ~@2 ot_kick ot_kick [ot_kick,ot_snare] ~@3 ot_kick ~ ot_kick ~]
    [ot_kick ot_kick ot_kick ot_kick ~@2 ot_kick ~ [ot_kick,ot_snare] ot_kick ot_kick ot_kick ~@2 ot_kick ~]
    [ot_kick ~@5 ot_kick ~@2 ot_kick ~@2 ot_kick ~@5 ot_kick ~@5 [ot_kick,ot_snare] ~@8 ot_kick ~@2 ot_snare ~ ot_rimsnare ot_tomhi ~@2 ot_tommid ~ ot_tommid ot_tomlow ~@2]
  >`,
  E: `<
    [ot_china ~ ~ ot_kick [ot_snare,ot_tomlow] ot_kick ~ ~]
    [ot_kick ~ ~ ot_kick [ot_snare,ot_tomlow] ot_kick ~ ~]
    [ot_kick ~ ~ ot_kick ot_snare ot_kick ~ ~]
    [ot_kick ~@5 ot_kick ~ ot_snare ~ ot_kick ~ ot_snare ot_tomhi ot_tommid ot_tomlow]
  >`,
  W: `<
    [ot_kick ~@2 ot_tommid ~@2 [ot_kick,ot_tomlow] ~ [ot_tomlow,ot_rimsnare,ot_snare] ~ ot_kick ~@2 ot_tomhi ot_tommid ~]
    [[ot_kick,ot_tomlow] ~@2 [ot_kick,ot_tommid] ~@2 [ot_kick,ot_tomlow] ~ [ot_rimsnare,ot_snare] ~ ot_kick ot_tomhi ~ ot_kick ot_tommid ot_tomlow]
    [[ot_kick,ot_tomlow] ~@2 [ot_tommid,ot_kick] ~@2 [ot_kick,ot_tomlow] ~ [ot_rimsnare,ot_snare] ~ ot_kick ot_kick ot_snare ot_tomhi [ot_kick,ot_tommid] ot_tomlow]
    [[ot_tomlow,ot_kick] ~@2 ot_kick ~@2 ot_kick ~@2 [ot_tommid,ot_kick] ot_kick ~ ot_kick ~@2 ot_kick ~@2 [ot_kick,ot_tomlow] ~@2 ot_kick ~@2 [ot_rimsnare,ot_snare] ~@2 [ot_tomhi,ot_kick] ~@2 [ot_kick,ot_tommid] ~@2 [ot_tomlow,ot_kick] ot_kick ~@13]
  >`,
  D: `<
    [ot_kick ~@2 ot_kick ~@2 ot_kick ~ [ot_rimsnare,ot_snare] ~ ot_kick ot_kick ~@2 ot_kick ~]
    [ot_kick ~@2 ot_kick ~@2 [ot_kick,ot_rimsnare] ~ [ot_rimsnare,ot_snare] ~ ot_kick ~@2 ot_kick ~@2]
    [ot_kick ~@8 ot_kick ot_kick ~@7 ot_kick ~@5 [ot_rimsnare,ot_snare] ~@5 ot_kick ~@2 ot_kick ~@8 ot_kick ~@5]
    [ot_kick ~@2 ot_kick ~@2 ot_kick ~ [ot_rimsnare,ot_snare] ~ ot_kick ot_kick ~@2 ot_kick ot_rimsnare]
  >`,
  D2: `<
    [ot_kick ~@2 ot_kick ~@2 ot_kick ~ [ot_rimsnare,ot_snare] ~ ot_kick ot_kick ~@2 ot_kick ~]
    [ot_kick ~@2 ot_kick ~@2 [ot_kick,ot_rimsnare] ~ [ot_rimsnare,ot_snare] ~ ot_kick ~@2 ot_kick ~@2]
    [ot_kick ~@2 ot_kick ~@2 ot_kick ~ [ot_rimsnare,ot_snare] ~ ot_kick ot_kick ~@2 ot_kick ~]
    [ot_kick ~@2 ot_kick ~@2 ot_kick ~ ot_kick ot_kick ot_kick ot_kick ot_kick ot_kick [ot_tomlow,ot_snare] ~]
  >`,
  Z: `<
    [ot_tomlow ot_kick ot_kick ot_kick ot_kick ~ ot_kick ~ [ot_kick,ot_snare] ot_kick ot_kick ot_kick ot_kick ot_kick ~@2]
    [ot_kick ~@3 ot_kick ot_kick ~@2 [ot_kick,ot_snare] ot_kick ot_kick ot_kick ot_kick ot_kick ot_kick ot_kick]
    [ot_kick [ot_kick,ot_snare] ot_kick [ot_kick,ot_snare] ~ ot_snare ot_kick ot_snare [ot_snare,ot_kick] ot_kick ot_kick ot_kick ~@2 ot_kick ~]
    [ot_kick ~@3 ot_kick ~@2 ot_kick [ot_snare,ot_kick] ~@2 ot_kick ot_snare [ot_tomhi,ot_kick] [ot_kick,ot_tommid] ot_tomlow]
  >`,
  B2: `<
    [ot_kick ot_kick ot_kick ot_kick [ot_kick,ot_snare] ot_kick ot_kick ot_kick ot_kick ot_kick ot_kick ot_kick [ot_snare,ot_kick] ot_kick ot_kick ot_kick]
    [ot_kick [ot_kick,ot_snare] ot_kick [ot_kick,ot_snare] ot_kick [ot_kick,ot_snare] ot_kick [ot_kick,ot_snare] ot_kick [ot_snare,ot_kick] ot_kick [ot_snare,ot_kick] ot_kick [ot_kick,ot_snare] ot_kick [ot_kick,ot_snare]]
    [ot_kick ot_kick ot_kick ot_kick [ot_snare,ot_kick] ot_kick ot_kick ot_kick ot_kick ot_kick ot_kick ot_kick [ot_kick,ot_snare] ot_kick ot_kick ot_kick]
    [ot_kick [ot_snare,ot_kick] ot_kick [ot_snare,ot_kick] ot_kick [ot_snare,ot_kick] ot_kick [ot_kick,ot_snare] ot_kick [ot_snare,ot_kick] ot_kick [ot_snare,ot_kick] [ot_kick,ot_snare] [ot_kick,ot_tomhi,ot_snare] [ot_tommid,ot_kick] [ot_kick,ot_tomlow,ot_snare]]
  >`,
  C2: `<
    [ot_kick ot_kick ot_kick ot_kick ~@2 ot_kick ~ [ot_kick,ot_snare] ot_kick ot_kick ot_kick ot_kick ~ ot_kick ~]
    [ot_kick ~@2 ot_kick ~@2 ot_kick ot_kick [ot_kick,ot_snare] ~@3 ot_kick ~ ot_kick ~]
    [ot_kick ot_kick ot_kick ot_kick ~@2 ot_kick ~ [ot_kick,ot_snare] ot_kick ot_kick ot_kick ~@2 ot_kick ~]
    [ot_kick ~ ot_kick ot_kick ot_kick ~ ot_kick ~ [ot_snare,ot_kick] ~@2 ot_kick ot_snare ot_tomhi [ot_kick,ot_tommid] [ot_tomlow,ot_kick]]
  >`,
  X: `<
    [ot_kick ot_kick ot_kick ot_kick ~@2 ot_kick ~ [ot_kick,ot_snare] ot_kick ot_kick ot_kick ot_kick ~ ot_kick ~]
    [ot_kick ~@2 ot_kick ~@2 ot_kick ot_kick [ot_kick,ot_snare] ~@3 ot_kick ~ ot_kick ~]
    [ot_kick ot_kick ot_kick ot_kick ~@2 ot_kick ~ [ot_kick,ot_snare] ot_kick ot_kick ot_kick ~@2 ot_kick ~]
    [ot_kick ~ ot_kick ot_kick ot_kick ~ ot_kick ~ [ot_kick,ot_snare] ~@2 ot_kick ot_snare ot_tomhi [ot_kick,ot_tommid] [ot_tomlow,ot_kick]]
  >`,
})).gain(level(0.8324, {E: 0.9, G: 1.15, I: 1.2})).fmap(byDrum({ot_china: 0.28, ot_kick: 1, ot_rimsnare: 0.38, ot_snare: 0.92, ot_tomhi: 0.63, ot_tomlow: 0.8, ot_tommid: 0.75})).velocity("[1.2 0.9 1 1 1.2 0.9 1 0.9 1.2 1 1 0.9 1.2 1 1 1]").layer((x) => x.orbit(BUS.kit), (x) => x.orbit(BUS.pulse).mul(gain(0.225))).postgain(1)

cymbals: s(part({
  I: `<
    [[ot_crash,ot_hat] ot_hat ot_hat ot_halfhat ot_hat ot_hat ot_hat ot_halfhat]
    [ot_hat ot_hat ot_hat ot_halfhat ot_hat ot_hat ot_hat ot_halfhat]!2
    [ot_hat ot_hat ot_hat ot_halfhat ot_hat ot_hat ot_hat [ot_crash2,ot_halfhat]]
  >`,
  G: "<ot_bell!3 [ot_ride ot_ride ot_ride ot_halfhat ot_ride ot_ride ot_ride [ot_crash2,ot_halfhat]]>",
  A: `<
    [[ot_crash,ot_ride] ot_ride ot_ride ot_halfhat ot_ride ot_ride ot_ride ot_halfhat]
    [ot_ride ot_ride ot_ride ot_halfhat ot_ride ot_ride ot_ride ot_halfhat]!2
    [ot_ride ot_ride ot_ride ot_halfhat ot_ride ot_ride ot_ride [ot_halfhat,ot_crash2]]
  >`,
  B: `<
    [[ot_ride,ot_crash] ot_ride ot_ride ot_halfhat ot_ride ot_ride ot_ride ot_halfhat]
    [ot_ride ot_ride ot_ride ot_halfhat ot_ride ot_ride ot_ride ot_halfhat]!2
    [ot_ride ot_ride ot_ride ot_halfhat ot_ride ot_ride ot_ride [ot_halfhat,ot_crash2]]
  >`,
  H: `<
    [[ot_crash,ot_ride] ot_ride ot_ride ot_halfhat ot_ride ot_ride ot_ride ot_halfhat]
    [ot_ride ot_ride ot_ride ot_halfhat ot_ride ot_ride ot_ride ot_halfhat]!2
    [ot_ride ot_ride ot_ride ot_halfhat ot_ride ot_ride ot_ride [ot_crash2,ot_halfhat]]
  >`,
  V: `<
    [[ot_hat,ot_crash] ot_hat ot_hat ot_halfhat ot_hat ot_hat ot_hat ot_halfhat]
    [ot_hat ot_hat ot_hat ot_halfhat ot_hat ot_hat ot_hat ot_halfhat]!2
    [ot_hat ot_hat ot_hat ot_halfhat ot_hat ot_hat ot_hat [ot_halfhat,ot_crash2]]
  >`,
  T: `<
    [ot_crash ot_ride ot_ride ot_halfhat ot_ride ot_ride ot_ride ot_halfhat]
    [ot_ride ot_ride ot_ride ot_halfhat ot_ride ot_ride ot_ride ot_halfhat]!3
  >`,
  C: `<
    [[ot_crash,ot_ride] ot_ride ot_ride ot_halfhat ot_ride ot_ride ot_ride ot_halfhat]
    [ot_ride ot_ride ot_ride ot_halfhat ot_ride ot_ride ot_ride ot_halfhat]!2
    [ot_ride ot_ride ot_ride ot_halfhat ~ ~ ~ ~]
  >`,
  E: `<
    [ot_crash ~ ot_ride ot_halfhat ~ ~ ot_ride ot_ride]
    [~ ~ ot_ride ot_halfhat ~ ~ ot_ride ot_ride]
    [~ ~ ~ ot_halfhat ~ ~ ot_ride ~]!2
  >`,
  W: `<
    [[ot_ride,ot_crash] ot_ride ot_halfhat ot_ride]
    [ot_ride ot_ride ot_halfhat ot_ride]
    [ot_ride ot_ride ot_ride ot_ride ot_halfhat ot_ride ot_ride ot_ride]
    [ot_ride ot_ride ot_ride ot_ride ot_halfhat ot_ride ~ ~]
  >`,
  D: "<[[ot_china,ot_ride] ot_ride ot_halfhat ot_ride] [ot_ride ot_ride ot_halfhat ot_ride]!3>",
  D2: `<
    [[ot_china,ot_ride] ot_ride ot_halfhat ot_ride]
    [ot_ride ot_ride ot_halfhat ot_ride]!2
    [ot_ride ot_ride ~ ~]
  >`,
  Z: `<
    [[ot_china,ot_crash] ot_ride ot_ride ot_halfhat ot_ride ot_ride ot_ride ot_halfhat]
    [ot_ride ot_ride ot_ride ot_halfhat ot_ride ot_ride ot_ride ot_halfhat]!2
    [ot_ride ot_ride ot_ride ot_halfhat [ot_ride,ot_china] ot_ride ot_ride [ot_crash2,ot_halfhat]]
  >`,
  C2: 'H',
  X: 'B',
})).gain(level(0.2484, {E: 1.35, W: 1.1})).fmap(byDrum({ot_bell: 1.58, ot_china: 1.82, ot_crash: 1.4, ot_crash2: 0.97, ot_halfhat: 0.65, ot_hat: 0.99, ot_ride: 1})).velocity("[1.1 1 0.7 1 1.1 1 1 1]*2").pan(0.385).orbit(BUS.cym).postgain(1)

blast: s(part({
  I: `<
    [ot_crash2 ot_halfhat ot_halfhat ot_halfhat]!2
    [ot_crash2 ot_kick ot_kick ot_kick [ot_halfhat,ot_kick] ot_kick ~ ot_kick ot_halfhat ot_kick ot_kick ot_kick [ot_halfhat,ot_kick] ~ ot_kick ot_kick]
    [ot_crash2 ot_kick ot_kick ot_kick ot_halfhat ot_kick ot_kick ~ ot_halfhat ot_kick ot_kick ~ [ot_halfhat,ot_kick] ~@2 ot_kick]
  >`,
  A: `<
    [ot_crash2 ~@3 ot_halfhat ot_kick ~ ot_kick ot_halfhat ~@3 ot_halfhat ~ ot_kick ot_kick]
    [ot_crash2 ot_kick ot_kick ot_kick ot_halfhat ~ ot_kick ot_kick [ot_halfhat,ot_kick] ~ ot_kick ot_kick ot_halfhat ot_kick ~ ot_kick]
    [ot_crash2 ~ ot_snare ~ [ot_kick,ot_halfhat] ot_kick ot_snare ot_kick ot_halfhat ~ ot_snare ~ [ot_kick,ot_halfhat] ot_kick ot_snare ot_kick]
    [ot_crash2 ot_kick ot_kick ot_kick ot_halfhat ot_kick ot_kick ~ ot_halfhat ot_kick ot_kick ~ [ot_halfhat,ot_kick] ~@2 ot_kick]
  >`,
  B: "ot_crash2 ot_halfhat ot_halfhat ot_halfhat",
  H: `<
    [ot_crash2 ~ ot_snare ~ ot_halfhat ot_kick ot_snare ot_kick ot_halfhat ~ ot_snare ~ ot_halfhat ~ [ot_snare,ot_kick] ot_kick]
    [ot_crash2 ot_kick [ot_snare,ot_kick] ot_kick ot_halfhat ~ [ot_snare,ot_kick] ot_kick [ot_halfhat,ot_kick] ~ [ot_kick,ot_snare] ot_kick ot_halfhat ot_kick ot_snare ot_kick]
    [ot_crash2 ~ ot_snare ~ [ot_halfhat,ot_kick] ot_kick ot_snare ot_kick ot_halfhat ~ ot_snare ~ [ot_halfhat,ot_kick] ot_kick ot_snare ot_kick]
    [ot_crash2 ot_kick [ot_snare,ot_kick] ot_kick ot_halfhat ot_kick [ot_snare,ot_kick] ~ ot_halfhat ot_kick [ot_kick,ot_snare] ~ [ot_halfhat,ot_kick] ~ ot_snare ot_kick]
  >`,
  V: `<
    [ot_crash2 ~@3 ot_halfhat ot_kick ~ ot_kick ot_halfhat ~@3 ot_halfhat ~ ot_kick ot_kick]
    [ot_crash2 ot_kick ot_kick ot_kick ot_halfhat ~ ot_kick ot_kick [ot_halfhat,ot_kick] ~ ot_kick ot_kick ot_halfhat ot_kick ~ ot_kick]
    [ot_crash2 ~ ot_snare ~ [ot_kick,ot_halfhat] ot_kick ot_snare ot_kick ot_halfhat ~ ot_snare ~ [ot_kick,ot_halfhat] ot_kick ot_snare ot_kick]
    [ot_crash2 ot_kick ot_kick ot_kick ot_halfhat ot_kick ot_kick ~ ot_halfhat ot_kick ot_kick ~ [ot_kick,ot_halfhat] ~@2 ot_kick]
  >`,
  T: `<
    [~ ~ ~ ot_bell ot_tomlow ot_bell ~ ~]
    [ot_bell ot_bell ot_bell ot_tomlow]
    [ot_bell ot_bell ot_bell [ot_bell,ot_tomlow]]
    [ot_bell ~@4 ot_bell ~@3 ot_bell ~@2 ot_tomlow ~@11]
  >`,
  C: `<
    [~@4 [ot_halfhat,ot_kick] ot_kick ~ ot_kick ot_halfhat ~@3 ot_halfhat ot_kick ~ ot_kick]
    [ot_crash2 ot_kick ot_kick ~ [ot_kick,ot_halfhat] ot_kick ~@2 ot_halfhat ot_kick ot_kick ot_kick ot_halfhat ot_kick ~ ot_kick]
    [ot_crash2 ~ ot_snare ~ [ot_kick,ot_halfhat] ot_kick ot_snare ot_kick ot_halfhat ~ ot_snare ~ [ot_halfhat,ot_kick] ot_kick ot_snare ot_kick]
    [ot_crash2 ot_kick ~@2 ot_halfhat ot_kick ~ ot_kick ot_halfhat ~@7]
  >`,
  W: `<
    [~@3 ot_tommid ~@2 ot_tomlow ~ ot_tomlow ~@4 ot_tomhi ot_tommid ~]
    [ot_tomlow ~@2 ot_tommid ~@2 ot_tomlow ~@4 ot_tomhi ~@2 ot_tommid ot_tomlow]
    [ot_tomlow ~@2 ot_tommid ~@2 ot_tomlow ~@5 ot_snare ot_tomhi ot_tommid ot_tomlow]
    [ot_tomlow ~@2 ot_tommid ~@2 ot_tomlow ~@2 ot_tomhi ot_tommid ot_tomlow ~@4]
  >`,
  D: "~ ot_hat ~ ot_hat ot_tomlow ot_hat ~ ot_hat",
  D2: `<
    [~ ot_hat ~ ot_hat ot_tomlow ot_hat ~ ot_hat]!3
    [~@2 ot_hat ~@3 ot_hat ~@2 ot_snare ~ ot_snare ~ ot_snare ~@2]
  >`,
  Z: `<
    [~@2 ot_snare ~ ot_halfhat ot_kick ot_snare ot_kick ot_halfhat ~ ot_snare ~ ot_halfhat ~ [ot_snare,ot_kick] ot_kick]
    [ot_crash2 ot_kick [ot_snare,ot_kick] ot_kick ot_halfhat ~ [ot_kick,ot_snare] ot_kick [ot_halfhat,ot_kick] ot_snare [ot_kick,ot_snare] [ot_snare,ot_kick] ot_halfhat [ot_kick,ot_snare] ot_snare [ot_snare,ot_kick]]
    [[ot_kick,ot_crash2] ot_kick [ot_snare,ot_kick] ot_kick [ot_kick,ot_halfhat] ot_kick [ot_snare,ot_kick] ot_kick ot_halfhat ~ ot_snare ~ [ot_halfhat,ot_kick] ot_kick ot_snare ot_kick]
    [ot_crash2 ot_kick [ot_snare,ot_kick] ot_kick ot_halfhat ot_kick [ot_kick,ot_snare] ~ ot_halfhat ot_kick [ot_kick,ot_snare] ~ [ot_halfhat,ot_kick] ~ ot_snare ot_kick]
  >`,
  C2: `<
    [ot_crash2 ~@3 [ot_halfhat,ot_kick] ot_kick ~ ot_kick ot_halfhat ~@3 ot_halfhat ot_kick ~ ot_kick]
    [ot_crash2 ot_kick ot_kick ~ [ot_kick,ot_halfhat] ot_kick ~@2 ot_halfhat ot_kick ot_kick ot_kick ot_halfhat ot_kick ~ ot_kick]
    [ot_crash2 ~ ot_snare ~ [ot_kick,ot_halfhat] ot_kick ot_snare ot_kick ot_halfhat ~ ot_snare ~ [ot_halfhat,ot_kick] ot_kick ot_snare ot_kick]
    [ot_crash2 ot_kick ~@2 ot_halfhat ot_kick ~ ot_kick ot_halfhat ot_kick ot_kick ~ [ot_halfhat,ot_kick] ot_kick ~@2]
  >`,
  X: `<
    [ot_crash2 ~@3 [ot_kick,ot_halfhat] ot_kick ~ ot_kick ot_halfhat ~@3 ot_halfhat ot_kick ~ ot_kick]
    [ot_crash2 ot_kick ot_kick ~ [ot_kick,ot_halfhat] ot_kick ~@2 ot_halfhat ot_kick ot_kick ot_kick ot_halfhat ot_kick ~ ot_kick]
    [ot_crash2 ~ ot_snare ~ [ot_kick,ot_halfhat] ot_kick ot_snare ot_kick ot_halfhat ~ ot_snare ~ [ot_halfhat,ot_kick] ot_kick ot_snare ot_kick]
    [ot_crash2 ot_kick ~@2 ot_halfhat ot_kick ~ ot_kick ot_halfhat ot_kick ot_kick ~ [ot_kick,ot_halfhat] ot_kick ~@2]
  >`,
})).gain(level(1.149, {W: 0.9})).fmap(byDrum({ot_bell: 0.3, ot_crash2: 0.15, ot_halfhat: 0.16, ot_hat: 0.12, ot_kick: 1, ot_snare: 0.83, ot_tomhi: 0.37, ot_tomlow: 0.45, ot_tommid: 0.38})).pan(0.564).orbit(BUS.blast).postgain(1)

air: s(part({
  I: "<~!3 [~ ~ ~ ~ ~ swell132 ~ ~]>",
  G: 'I',
  A: "<subdrop ~!2 [~ ~ ~ ~ ~ swell132 ~ ~]>",
  B: 'I',
  H: 'A',
  V: 'I',
  T: 'I',
  C: "<subdrop ~!3>",
  Z: 'A',
  C2: 'A',
  X: 'I',
})).gain(level(1.458, {Z: 1.5})).fmap(byDrum({subdrop: 1.95, swell132: 1})).pan(0.461).orbit(BUS.air).postgain(1)

scene: s('ot_scene').n(arrange(...FORM.map((name, i) => [4, pure(i)])))

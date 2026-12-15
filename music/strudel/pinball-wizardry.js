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
const FORM = ['A', 'I', 'C', 'P', 'M', 'M2', 'K', 'U', 'G', 'P2', 'Y', 'H', 'C2', 'F', 'N', 'X']
const LAYER_OF = {A: 'blend', C: 'blend', F: 'blend', G: 'blend', H: 'blend', I: 'blend', K: 'blend', M: 'blend', N: 'blend', P: 'blend', U: 'blend', X: 'blend', Y: 'blend'}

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

const BUS = {chip: 101, clean: 102, guest: 103, pulse: 104, guitar: 105, bass: 106, kit: 107, cym: 108, lead: 109, blast: 110, edge: 111, scream: 112, air: 113, feature: 114}
const SCENES = {menu: [1, 0, 0], drive: [0.83, 0.72, 0], final: [0.76, 0.82, 0.92], blend: [0.89, 0.76, 0.31]}
const BOOST = {}
await overtime.mix({
  bpm: BPM,
  buses: [
    {orbit: BUS.chip, kind: 'solo', scale: [0.695368, 0.281911], echo: 0.15, width: 1, weights: [0.45, 0.088, 0.08]},
    {orbit: BUS.scream, kind: 'solo', scale: [0.177533, 0.178201], echo: 0.15, width: 1, weights: [0, 0, 0.143]},
    {orbit: BUS.lead, kind: 'solo', scale: [0.44001, 0.294098], echo: 0.25, width: 1, weights: [0.23, 0.36, 0.076]},
    {orbit: BUS.guest, kind: 'solo', scale: [0.73169, 0.292344], echo: 0.15, width: 1, weights: [0.398, 0.128, 0.071]},
    {orbit: BUS.clean, kind: 'solo', scale: [0.800108, 0.294504], echo: 0.25, width: 1, weights: [0.32, 0.058, 0]},
    {orbit: BUS.kit, kind: 'drums', scale: [0.435049, 0.254818], echo: 0, width: 1, weights: [0, 0.89, 0]},
    {orbit: BUS.blast, kind: 'drums', scale: [0.184037, 0.249622], echo: 0, width: 1, weights: [0, 0, 0.39]},
    {orbit: BUS.cym, kind: 'drums', scale: [0.121666, 0.233735], echo: 0, width: 1, weights: [0, 0.166, 0]},
    {orbit: BUS.guitar, kind: 'guitar', scale: [0.663352, 0.289384], echo: 0, width: 1, weights: [0.31, 1.08, 0.12]},
    {orbit: BUS.edge, kind: 'guitar', scale: [0.249601, 0.241254], echo: 0, width: 1, weights: [0, 0.057, 0.69]},
    {orbit: BUS.bass, kind: 'bass', scale: [0.574954, 0.288656], echo: 0, width: 1, weights: [0, 0.285, 0]},
    {orbit: BUS.pulse, kind: 'plain', scale: [0.511617, 0.296273], echo: 0, width: 1, weights: [0.68, 0, 0]},
    {orbit: BUS.air, kind: 'plain', scale: [0.109302, 0.144606], echo: 0, width: 1, weights: [0.062, 0.14, 0.037]},
  ],
  feature: {orbit: BUS.feature, weights: [0.224, 0.17, 0.074], space: false},
  layers: [0.41676, 0.472191, 0.577571],
  final: 0.745138,
  sections: FORM.map((name) => SCENES[layerOf(name)].map((gain, j) => gain * (BOOST[name]?.[j] ?? 1))),
})

chip: note(part({
  A: `<
    [e5 b4 g4 b4 f#5 b4 g4 b4]
    [g5 f#5 e5 d5 c#5@2 b4 d5]
    [c#5 a4 f#4 a4 e5 c#5 a4 c#5]
    [f#5@2 e5 c#5 b4 a4 g4 f#4]
  >`,
  I: 'A',
  C: `<
    [b5@2 g5 f#5 e5@2 d5 b4]
    [a5 f#5 d5 b4 d5@2 e5 f#5]
    [e5 c#5 a4 c#5 a5 f#5 e5 c#5]
    [d5@2 c#5 b4 a4 g4 f#4@2]
  >`,
  P: "<[e5 f#5] [g5 e5 c#5 b4] [c#5 f#4 e5 a4] [f#5 e5 b4 g4]>",
  M: 'A',
  K: 'A',
  U: "<[e5 g4 f#5 g4] [g5 e5 c#5 b4] [c#5 f#4 e5 a4] [f#5 e5 b4 g4]>",
  G: `<
    [f#4 c#5 f#5 f#5 c#5 f#5 c#6 f#5]
    [a4 e5 a5 a5 e5 a5 e6 a5]
    [c#5 g#5 c#6 c#6 g#5 c#6 g#6 c#6]
    [b4 f#5 b5 b5 f#5 b5 f#6 b5]
  >`,
  P2: 'A',
  Y: 'U',
  H: 'C',
  F: 'C',
  N: 'C',
  X: 'C',
})).s("ot_chip").n(3).gain(level(1, {G: 0.55, H: 0.75, K: 0.7, M: 0.7, N: 0.6, P: 0.7, U: 0.4, Y: 0.7})).orbit(BUS.chip).postgain(1)

chipEcho: note(part({
  A: `<
    [~ e6 ~@5 b5 ~@5 g5 ~@2]
    [~ g6 ~@5 d6 ~ c#6 ~@3 b5 ~@2]
    [~ c#6 ~@5 a5 ~@5 a5 ~@2]
    [~ f#6 ~@5 c#6 ~@5 g5 ~@2]
  >`,
  I: "<~ [~@9 c#6 ~@6] ~ [~ f#6 ~@14]>",
  C: `<
    [~ b6 ~@5 f#6 ~ e6 ~@3 d6 ~@2]
    [~ a6 ~@5 b5 ~ d6 ~@3 e6 ~@2]
    [~ e6 ~@5 c#6 ~@5 e6 ~@2]
    [~ d6 ~@5 b5 ~@5 f#5 ~@2]
  >`,
  H: "<[~ b6 ~@7 e6 ~@6] [~@9 d6 ~@6] ~ [~ d6 ~@11 f#5 ~@2]>",
  F: 'H',
  X: 'H',
})).s("ot_chip").n(3).gain(level(0.4525, {H: 0.75})).pan(0.659).orbit(BUS.chip).postgain(1)

chipLow: note(part({
  C: "<[b4 g4 e4 d4] [a4 d4 d4 e4] [e4 a3 a4 e4] [d4 c#4 a3 f#3]>",
  F: 'C',
  X: 'C',
})).s("ot_chip").n(3).gain(level(0.6505)).pan(0.604).orbit(BUS.chip).postgain(1)

chipArp: note(part({
  F: `<
    [~ e4 ~ b4 ~ e5 ~ b4 ~ e4 ~ e5 ~ b4 ~ e4]
    [~ a5 ~ d6 ~ a5 ~ d5 ~ d6 ~ a5 ~ d5 ~ d5]
    [~ a5 ~ e5 ~ a4 ~ a5 ~ e5 ~ a4 ~ a4 ~ e5]
    [~ f#5 ~ b4 ~ b5 ~ f#5 ~ b4 ~ b4 ~ f#5 ~ b5]
  >`,
})).s("ot_chip").n(3).gain(level(0.24)).orbit(BUS.chip).postgain(1)

lead: note(part({
  A: `<
    [~ ~ ~ ~ f#6 b5 g5 b5]
    [~ ~ ~ ~ c#6@2 b5 d6]
    [~ ~ ~ ~ e6 c#6 a5 c#6]
    [f#6@2 e6 c#6 b5 a5 g5 f#5]
  >`,
  C: `<
    [b6@2 g6 f#6 e6@2 d6 b5]
    [~ ~ d6 b5 d6@2 e6 f#6]
    [e6 c#6 a5 c#6 a6 f#6 e6 c#6]
    [~ ~ c#6 b5 a5 g5 f#5@2]
  >`,
  K: "<[e5 f#5] [g5 c#5] [c#5 e5] [f#5 b4]>",
  H: `<
    [b6@6 g7 g6@2 f#6@3 e6@6 d7 d6@2 b5@3]
    [a7 a6@2 f#6@3 d7 d6@2 b5@3 d6@6 e7 e6@2 f#6@3]
    [e7 e6@2 c#6@3 a6 a5@2 c#6@3 a7 a6@2 f#6@3 e7 e6@2 c#6@3]
    [d6@6 c#7 c#6@2 b5@3 a6 a5@2 g5@3 f#5@6]
  >`,
  F: 'H',
  N: `<
    [b6@2 g6 f#6 e6@2 d6 b5]
    [a6 f#6 d6 b5 d6@2 e6 f#6]
    [e6 c#6 a5 c#6 a6 f#6 e6 c#6]
    [d6@2 c#6 b5 a5 g5 f#5@2]
  >`,
  X: 'N',
})).s("ot_voice").n(3).glide(part({
  A: "<[~ ~ ~ ~ -8 7 4 -4] [~ ~ ~ ~ -2@2 2 -3] [~ ~ ~ ~ -2 3 4 -4] [-5@2 2 3 2 2 2 1]>",
  C: "<[-8@2 4 1 2@2 2 3] [~ ~ -3 3 -3@2 -2 -2] [2 3 4 -4 -8 3 2 3] [~ ~ 0 2 2 2 1@2]>",
  K: "<[2 -2] [-1 6] [0 -3] [-2 7]>",
  H: `<
    [-8@6 -8 8@2 1@3 2@6 -8 8@2 3@3]
    [-8 8@2 3@3 -8 8@2 3@3 -3@6 -8 8@2 -2@3]
    [-8 8@2 3@3 -8 8@2 -4@3 -8 8@2 3@3 -8 8@2 3@3]
    [-1@6 -8 8@2 2@3 -8 8@2 2@3 1@6]
  >`,
  F: 'H',
  N: "<[-8@2 4 1 2@2 2 3] [-8 3 4 3 -3@2 -2 -2] [2 3 4 -4 -8 3 2 3] [-1@2 1 2 2 2 1@2]>",
  X: 'N',
})).accent(part({
  A: "<[~ ~ ~ ~ 0 0 1 0] [~ ~ ~ ~ 1@2 1 0] [~ ~ ~ ~ 0 0 1 0] [1@2 0 0 0 0 1 0]>",
  C: "<[1@2 0 0 1@2 1 0] [~ ~ 0 0 1@2 1 0] [0 0 0 0 0 0 1 0] [~ ~ 0 0 0 0 1@2]>",
  K: "0*2",
  H: `<
    [1@6 0 0@2 0@3 1@6 0 0@2 0@3]
    [0 0@2 0@3 0 0@2 0@3 1@6 0 0@2 0@3]
    [0 0@2 0@3 0 0@2 0@3 0 0@2 0@3 0 0@2 0@3]
    [1@6 0 0@2 0@3 0 0@2 0@3 1@6]
  >`,
  F: 'H',
  N: "<[0@2 0 0 0@2 0 0] [0 0 0 0 0@2 0 0] 0*8 [0@2 0 0 0 0 0@2]>",
  X: "<[1@2 0 0 1@2 1 0] [0 0 0 0 1@2 1 0] [0 0 0 0 0 0 1 0] [1@2 0 0 0 0 1@2]>",
})).gain(level(1, {A: 0.8, K: 0.5, N: 0.6})).orbit(BUS.lead).postgain(1)

scream: note(part({
  C: "<[b7 ~ ~ f#7 ~ ~ d7 ~] [~ ~ ~ b6 ~ ~ e7 ~] [e7 ~ ~ c#7 ~ f#7 e7 ~] [~ ~ ~ b6 ~ g6 f#6 ~]>",
  H: "<[b7 ~ ~ f#7 ~ ~ ~ ~] [~ ~ ~ b6 ~ ~ ~ ~] [~ ~ ~ c#7 ~ f#7 ~ ~] [d7 ~ ~ b6 ~ g6 f#6 ~]>",
  F: 'H',
})).s("ot_voice").n(3).glide(-7).accent(1).gain(level(1.188)).pan(0.638).orbit(BUS.scream).postgain(1)

clean: note(part({
  A: `<
    [e3 ~ b3 ~ g4 ~@2 b4 ~@2 e4 ~ g4 ~@3]
    [b3 ~ f#4 ~ d5 ~@2 f#5 ~@2 b4 ~ d5 ~@3]
    [c#4 ~ g#4 ~ e5 ~@2 g#5 ~@2 c#5 ~ e5 ~@3]
    [a3 ~ e4 ~ c#5 ~@2 e5 ~@2 a4 ~ c#5 ~@3]
  >`,
  I: 'A',
  C: `<
    [e3 ~ b3 ~ g4 ~@2 b4 ~@2 e4 ~ g4 ~@3]
    [d4 ~ a4 ~ f#5 ~@2 a5 ~@2 d5 ~ f#5 ~@3]
    [a3 ~ e4 ~ c#5 ~@2 e5 ~@2 a4 ~ c#5 ~@3]
    [b3 ~ f#4 ~ d5 ~@2 f#5 ~@2 b4 ~ d5 ~@3]
  >`,
  P: "<[~ e3 ~ e3 ~ e3 ~ e3] [~ b3 ~ b3 ~ b3 ~ b3] [~ c#3 ~ c#3 ~ c#3 ~ c#3] [~ a3 ~ a3 ~ a3 ~ a3]>",
  M: 'P',
  K: 'P',
  U: `<
    [e3 ~@2 b3 ~@2 e4 ~@3 b3 ~@3 e4 ~]
    [b3 ~@2 f#4 ~@2 b4 ~@3 f#4 ~@3 b4 ~]
    [c#3 ~@2 g#3 ~@2 c#4 ~@3 g#3 ~@3 c#4 ~]
    [a3 ~@2 e4 ~@2 a4 ~@3 e4 ~@3 a4 ~]
  >`,
  G: `<
    [f#3 ~ c#4 ~ a4 ~@2 c#5 ~@2 f#4 ~ a4 ~@3]
    [a3 ~@5 e4 ~@5 c#5 ~@8 e5 ~@2 e5 ~@3 g#5 ~ a4 ~@2 b5 ~@2 c#5 ~ e5 ~@9]
    [c#4 ~ g#4 ~ e5 ~@2 g#5 ~@2 c#5 ~ e5 ~@3]
    [b3 ~@5 f#4 ~@5 d5 ~@8 f#5 ~@2 f#5 ~@3 a5 ~ b4 ~@2 c#6 ~@2 d5 ~ f#5 ~@9]
  >`,
  Y: 'P',
  H: 'C',
  F: 'C',
  N: "<[~ e3 ~ e3 ~ e3 ~ e3] [~ d3 ~ d3 ~ d3 ~ d3] [~ a3 ~ a3 ~ a3 ~ a3] [~ b3 ~ b3 ~ b3 ~ b3]>",
  X: 'C',
})).s("ot_clean").n(irand(3)).gain(level(0.7637, {G: 2.75, I: 2.75, K: 1.2, M: 1.2, P: 1.2, U: 2.1, Y: 1.2})).velocity("[1.25 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1]").pan(0.538).orbit(BUS.clean).postgain(1)

pad: note(part({
  A: "<[[b3,g4,e4]] [[f#4,d5,b4]] [[g#4,e5,c#5]] [[e4,c#5,a4]]>",
  I: 'A',
  C: "<[[b3,g4,e4]] [[a4,f#5,d5]] [[e4,c#5,a4]] [[f#4,d5,b4]]>",
  G: "<[[c#4,a4,f#4]] [[e4,c#5,a4]] [[g#4,e5,c#5]] [[f#4,d5,b4]]>",
  H: 'C',
  F: 'C',
  X: 'C',
})).s("ot_pad").gain(level(0.1754)).pan(0.573).orbit(BUS.clean).postgain(1)

steelpan: note(part({
  A: "<[e5 g4 f#5 g4] [g5 e5 c#5 ~, ~ ~ ~ b4] [c#5 f#4 e5 a4] [f#5 ~ b4 g4, ~ e5 ~ ~]>",
  C: `<
    [b5@3 f#5@2 ~ d5@2, b4@2 ~ f#4 ~ ~ d4 ~, ~ ~ g5@2 e5@3 b4, ~ ~ g4 ~ e4@2 ~ b3]
    [a5@2 d5@2 d5@3 f#5, a4 ~ d4 ~ d4@2 ~ f#4, ~ f#5@2 b4@2 ~ e5@2, ~ f#4 ~ b3 ~ ~ e4 ~]
    [e5 a4 a5 e5, e4 a3 a4 e4, ~ c#5@2 c#5@2 f#5@2 c#5, ~ c#4 ~ c#4 ~ f#4 ~ c#4]
    [d5@3 b4@2 g4@2 ~, d4@2 ~ b3 ~ g3 ~ ~, ~ c#5 a4 f#4, ~ c#4 a3 f#3]
  >`,
  P: `<
    [e4 f#4]
    [g4 e4 c#4 b3]
    [c#4 f#3 e4 a3, ~ a3@2 a3@2 c#4@2 ~]
    [f#4 e4 b3 g3, ~ ~ ~ c#4@2 a3@2 f#3]
  >`,
  M: `<
    [e4 g3 f#4 g3, e5 g4 f#5 g4, ~ b3@2 b3@2 b3@2 b3]
    [g4 e4 c#4 b3, g5 e5 c#5 b4, ~ f#4@2 d4@2 ~ ~ d4]
    [c#4 f#3 e4 a3, c#5 f#4 e5 a4, ~ a3@2 a3@2 c#4@2 c#4]
    [f#4 e4 b3 g3, f#5 e5 b4 g4, ~ ~ ~ c#4@2 a3@2 f#3]
  >`,
  M2: `<
    [e4 g3 f#4 g3, e5 g4 f#5 g4, ~ b3@2 b3@2 b3@2 b3, ~ b4 ~ b4 ~ b4 ~ b4]
    [g4 e4 c#4 b3, g5 e5 c#5 b4, ~ f#4@2 d4@2 ~ ~ d4, ~ f#5 ~ d5 ~ ~ ~ d5]
    [c#4 f#3 e4 a3, c#5 f#4 e5 a4, ~ a3@2 a3@2 c#4@2 c#4, ~ a4 ~ a4 ~ c#5 ~ c#5]
    [f#4 e4 b3 g3, f#5 e5 b4 g4, ~ ~ ~ c#4@2 a3@2 f#3, ~ ~ ~ c#5 ~ a4 ~ f#4]
  >`,
  K: 'M',
  U: "<[e4 g3 f#4 g3] [g4 e4 c#4 b3] [c#4 f#3 e4 a3] [f#4 e4 b3 g3]>",
  G: "<[~@3 a4 ~ c#5@2 ~] [~ e4 ~ c#5@3 ~@2] [~@3 g#4 ~ e5@2 ~] [~ f#4 ~ d5@2 c#5 b4 ~]>",
  P2: 'M2',
  Y: "<[e4 ~ g4 b4 ~ f#4 ~ g4] [~ g4 e4@2 ~ c#4 b3 ~] [c#4 ~ e4 ~ g#4 e4 ~ c#4] [~ e4 f#4@2 e4 ~ b4 c#5]>",
  H: 'C',
  F: `<
    [b5@3 f#5@2 ~ d5@2, ~ ~ g5@2 e5@3 b4]
    [a5@2 d5@2 d5@3 f#5, ~ f#5@2 b4@2 ~ e5@2]
    [e5 a4 a5 e5, ~ c#5@2 c#5@2 f#5@2 c#5]
    [d5@3 b4@2 g4@2 ~, ~ c#5 a4 f#4]
  >`,
  N: `<
    [b5@3 f#4@2 ~ [d4,d5]@2, b4@2 [g4,g5]@2 e5@3 b3, ~ e4]
    [[a4,a5]@2 [d4,d5]@2 d5@3 f#4, ~ f#4@2 b3@2 ~ [e4,e5]@2, ~ d4]
    [[e4,e5] [a3,a4] [a4,a5] [e4,e5], ~ c#4@2 c#4@2 f#4@2 c#4]
    [d5@3 b3@2 g3@2 ~, d4 [c#4,c#5] [a3,a4] f#4, ~ ~ ~ f#3]
  >`,
  X: 'F',
})).s("ot_steelpan").gain(level(1.9, {A: 0.62, C2: 0.8, G: 1.35, H: 0.85, K: 1.55, M: 1.35, M2: 1.15, P: 1.15, U: 1.55, Y: 1.45})).velocity("[1.08 0.85 0.94 1.12 0.88 0.98 1.06 0.86]").layer((x) => x.orbit(BUS.guest), (x) => x.orbit(BUS.clean).mul(gain(0.186))).postgain(1)

rhodes: note(part({
  M2: "<[e4 g3 f#4 g3] [g4 e4 c#4@2, ~ ~ ~ b3] [c#4 f#3 e4 a3] [f#4@2 b3 g3, ~ e4 ~ ~]>",
  Y: `<
    [[e3,b3]@2 ~ [e3,b3]@2 [e3,b3]@2 ~]
    [[b3,f#4]@2 ~ [b3,f#4]@2 [b3,f#4]@2 ~]
    [[c#3,g#3]@2 ~ [c#3,g#3]@2 [c#3,g#3]@2 ~]
    [[a3,e4]@2 ~ [a3,e4]@2 [a3,e4]@2 ~]
  >`,
  H: `<
    [b5@2 ~ f#5 ~ ~ d5 ~, ~ ~ g5 ~ e5@2 ~ b4]
    [a5 ~ d5 ~ d5@2 ~ f#5, ~ f#5 ~ b4 ~ ~ e5 ~]
    [e5 a4 a5 e5, ~ c#5 ~ c#5 ~ f#5 ~ c#5]
    [d5@2 ~ b4 ~ g4 ~ ~, ~ c#5 a4 f#4]
  >`,
  C2: 'H',
  N: `<
    [b4@2 ~ f#4@2 ~ d4@2, ~ ~ g4@2 e4@2 ~ b3]
    [a4@2 d4@2 d4@2 ~ f#4, ~ f#4@2 b3@2 ~ e4@2]
    [e4 a3 a4 e4, ~ c#4@2 c#4@2 f#4@2 c#4]
    [d4@2 ~ b3@2 g3@2 ~, ~ c#4 a3 f#3]
  >`,
})).s("ot_rhodes").gain(level(0.78, {C2: 0.6, H: 0.65, Y: 0.9})).orbit(BUS.clean).postgain(1)

pizzicato: note(part({
  P2: "<[e4 g3 f#4 g3] [g4 e4 c#4 b3] [c#4 f#3 e4 a3] [f#4 e4 b3 g3]>",
  C2: `<
    [b4@2 ~ f#4 ~ ~ d4 ~, ~ ~ g4 ~ e4@2 ~ b3]
    [a4 ~ d4 ~ d4@2 ~ f#4, ~ f#4 ~ b3 ~ ~ e4 ~]
    [e4 a3 a4 e4, ~ c#4 ~ c#4 ~ f#4 ~ c#4]
    [d4@2 ~ b3 ~ g3 ~ ~, ~ c#4 a3 f#3]
  >`,
  N: "<[~ e3 ~ e3 ~ e3 ~ e3] [~ d3 ~ d3 ~ d3 ~ d3] [~ a3 ~ a3 ~ a3 ~ a3] [~ b3 ~ b3 ~ b3 ~ b3]>",
})).s("ot_pizzicato").gain(level(0.407, {N: 1.8, P2: 1.85})).orbit(BUS.clean).postgain(1)

slap: note(part({
  A: `<
    [e1 e1 ~ e1 ~ ~ ~ e1]
    [b1@3 ~ f#2 ~@3 b1 b1 ~@6]
    [c#1@2 ~@4 c#1 ~@4 c#1 c#1@2 ~@2]
    [a1 ~ ~ a1 ~ ~ ~ e2]
  >`,
  I: "<[e1 ~ ~ e1 b1 e1 ~ ~] [b1 ~ ~ b1 f#2 b1 ~ ~] [c#1 ~ ~ c#1 g#1 c#1 ~ ~] [a1 ~ ~ a1 ~ ~ ~ e2]>",
  C: `<
    [e1@3 ~ e1 ~@3 e1@2 ~ b1 ~@2 e1 ~]
    [d1@3 ~ a1 ~@3 d1 d1 ~@6]
    [a1@3 ~ a1 ~@3 a1@2 ~ e2 ~@2 a1 ~]
    [b1 ~ ~ b1 ~ ~ ~ f#2]
  >`,
  P: "<[e1 ~ ~ e1 ~ ~ ~ e1] [b1@3 ~ f#2 ~@3 b1 b1 ~@6] [c#1 ~ ~ c#1 ~ ~ ~ c#1] [a1 ~ ~ a1 ~ ~ ~ e2]>",
  M: 'P',
  K: 'P',
  U: "<[e1@2 ~ ~ ~ ~ ~ e1] [b1@2 ~ ~ ~ b1@2 ~] [c#1@2 ~ ~ ~ ~ ~ c#1] [a1@2 ~ ~ ~ a1@2 ~]>",
  G: "<[f#1@2 ~ ~ ~ ~ ~ f#1] [a1@2 ~ ~ ~ a1@2 ~] [c#1@2 ~ ~ ~ ~ ~ c#1] [b1@2 ~ ~ ~ b1@2 ~]>",
  Y: `<
    [e1@2 ~ e1 ~@6 e1 ~@5]
    [b1@3 ~ f#2@2 ~@3 b1 b1 ~@5]
    [c#1@2 ~ c#1 ~@6 c#1 ~@5]
    [a1@3 ~ e2@2 ~@3 a1 a1 ~@5]
  >`,
  H: `<
    [e1 e1 ~ e1 ~ ~ ~ e1]
    [d1@3 ~ a1 ~@3 d1 d1 ~@6]
    [a1@2 ~@4 a1 ~@4 a1 a1@2 ~@2]
    [b1 ~ ~ b1 ~ ~ ~ f#2]
  >`,
  F: 'C',
  N: 'H',
  X: 'C',
})).s("ot_slap_fret").gain(level(0.968, {G: 0.75, I: 1.1, U: 0.75, Y: 1.2})).orbit(BUS.feature).postgain(1)

pop: note(part({
  A: "<[~@3 e2 ~@7 e2 ~@4] [~@5 b2 ~@4 b2 ~@5] [~@3 c#2 ~@4 c#2@2 ~@4 c#2 ~] [~@3 a2 ~@7 a2 ~@3 a2]>",
  I: "<[~@3 e2@2 ~@8 e2@2 ~] [~@3 b2@2 ~@8 b2@2 ~] [~@3 c#2@2 ~@8 c#2@2 ~] [~@3 a2 ~@7 a2 ~@3 a2]>",
  C: "<[~ ~ ~ e2 ~ ~ e2 ~] [~@5 d2 ~@4 d2 ~@5] [~ ~ ~ a2 ~ ~ a2 ~] [~@3 b2 ~@7 b2 ~@3 b2]>",
  P: "<[~@3 e2 ~@7 e2 ~@4] [~@5 b2 ~@4 b2 ~@5] [~@3 c#2 ~@7 c#2 ~@4] [~@3 a2 ~@7 a2 ~@3 a2]>",
  M: 'P',
  K: 'P',
  U: "<[~ ~ ~ e2 ~ ~ ~ ~] [~ ~ ~ ~ ~ ~ ~ b2] [~ ~ ~ c#2 ~ ~ ~ ~] [~ ~ ~ ~ ~ ~ ~ a2]>",
  G: "<[~ ~ ~ f#2 ~ ~ ~ ~] [~ ~ ~ ~ ~ ~ ~ a2] [~ ~ ~ c#2 ~ ~ ~ ~] [~ ~ ~ ~ ~ ~ ~ b2]>",
  Y: "<[~ e2 ~ e2] [~ ~ ~ b2 ~ ~ ~ ~] [~ c#2 ~ c#2] [~ ~ ~ a2 ~ ~ ~ ~]>",
  H: "<[~@3 e2 ~@7 e2 ~@4] [~@5 d2 ~@4 d2 ~@5] [~@3 a2 ~@4 a2@2 ~@4 a2 ~] [~@3 b2 ~@7 b2 ~@3 b2]>",
  F: 'C',
  N: 'H',
  X: 'C',
})).s("ot_pop_fret").gain(level(0.66, {G: 0.75, I: 1.1, U: 0.75, Y: 1.2})).orbit(BUS.feature).postgain(1)

fretless: note(part({
  A: "<[~ b1] [~@13 f#2@2 ~] [~@7 g#1 ~@8] [~ e2]>",
  I: "<~!3 [~ e2]>",
  C: "<~ [~@13 a1@2 ~] ~ [~ f#2]>",
  P: "<[~ b1] [~@13 f#2@2 ~] [~ g#1] [~ e2]>",
  M: 'P',
  K: 'P',
  U: "<[~ ~ ~ ~ ~ b1@2 ~] [~ ~ ~ f#2 ~ ~ ~ ~] [~ ~ ~ ~ ~ g#1@2 ~] [~ ~ ~ e2 ~ ~ ~ ~]>",
  G: "<[~ ~ ~ ~ ~ c#2@2 ~] [~ ~ ~ e2 ~ ~ ~ ~] [~ ~ ~ ~ ~ g#1@2 ~] [~ ~ ~ f#2 ~ ~ ~ ~]>",
  Y: "<[~@6 b1@3 ~@6 b1] [~ ~ ~ f#2] [~@6 g#1@3 ~@6 g#1] [~ ~ ~ e2]>",
  H: "<[~ b1] [~@13 a1@2 ~] [~@7 e2 ~@8] [~ f#2]>",
  F: 'C',
  N: 'H',
  X: 'C',
})).s("ot_fretless_fret").glide(part({
  A: "<[~ 0] [~@13 -2.25@2 ~] [~@7 0 ~@8] [~ -2.25]>",
  I: "<~!3 [~ -2.25]>",
  C: "<~ [~@13 -2.25@2 ~] ~ [~ -2.25]>",
  P: "<[~ 0] [~@13 -2.25@2 ~] [~ 0] [~ -2.25]>",
  M: 'P',
  K: 'P',
  U: "<[~ ~ ~ ~ ~ -2.25@2 ~] [~ ~ ~ 0 ~ ~ ~ ~]>",
  G: 'U',
  Y: "<[~@6 -2.25@3 ~@6 0] [~ ~ ~ -2.25]>",
  H: 'A',
  F: 'C',
  N: 'A',
  X: 'C',
})).gain(level(0.924, {A: 1.1, G: 0.8, H: 1.1, I: 1.1, K: 1.1, M: 1.1, N: 1.1, P: 1.1, U: 0.8, Y: 1.2})).velocity("[1 1 1 1 1 1 1.1 1 1 1 0.9 1 1 0.9 1 1]").orbit(BUS.feature).postgain(1)

riff: note(part({
  A: `<
    [e1 e1@2 e1@2 e1 e1@2 e1@2 e1 e1@2 e1@2 e1]
    [b1@2 b1@2 b1 b1@2 b1@2 b1 b1@2 b1@2 b1@2]
    [c#2@2 c#2 c#2@2 c#2@2 c#2 c#2@2 c#2@2 c#2 c#2@3]
    [a1 a1@2 a1@3 a1@2 a1 a1@2 a1@2 a1@3]
  >`,
  I: `<
    [e1@3 e1@3 e1@2 e1@2 e1@3 e1 e1@2]
    [b1@3 b1@3 b1@2 b1@2 b1@3 b1 b1@2]
    [c#2@3 c#1@3 c#2@2 c#2@2 c#1@3 c#2 c#1@2]
    [a1 a1@2 a1@3 a1@2 a1 a1@2 a1@2 a1@3]
  >`,
  C: `<
    [~@6 e1@2 e1@3 e1 e1@2 e1@2]
    [d2@3 d2@3 d2 d2@5 d2@2 d2@2]
    [~@3 a1@3 a1@2 a1@3 a1@3 a1@2]
    [b1@2 b1 b1 b1@2 b1@5 b1@3 b1 b1]
  >`,
  P: "<[e1 e1@2 e1@2 e1@2 e1] [~ b1@2 b1@2 b1@2 b1] [~ c#1@2 c#1@2 c#1@2 c#1] [~ a1@2 a1@2 a1@2 a1]>",
  M: "<[~ e1@2 e1@2 e1@2 e1] [~ b1@2 b1@2 b1@2 b1] [~ c#1@2 c#1@2 c#1@2 c#1] [~ a1@2 a1@2 a1@2 a1]>",
  K: 'M',
  G: "<[~ f#1] [~ a1] [~ c#2] [~ b1]>",
  Y: "<[e1@3 e1@2 e1@3] [b1@3 b1@2 b1@3] [c#1@3 c#1@2 c#1@3] [a1@3 a1@2 a1@3]>",
  H: `<
    [e1 e1@2 e1@2 e1 e1@2 e1@2 e1 e1@2 e1@2 e1]
    [d2@2 d2@2 d2 d2@2 d2@2 d2 d2@2 d2@2 d2@2]
    [a1@2 a1 a1@2 a1@2 a1 a1@2 a1@2 a1 a1@3]
    [b1 b1@2 b1@3 b1@2 b1 b1@2 b1@2 b1@3]
  >`,
  F: 'C',
  N: "<e1*8 d1*8 a1*8 b1*8>",
  X: 'C',
})).s("ot_palm").withHap(mute(1.67)).gain(level(1.273, {G: 0.3, N: 0.9, P: 0.6, Y: 0.55})).velocity("[1.15 1 0.9 1 1.15 1 1 1 1.15 1 1 1 1.15 1 1 1]").layer((x) => x.n(irand(3)).pan(0.136), (x) => x.n(irand(3).add(1).mod(3)).pan(0.864).nudge(.003)).orbit(BUS.guitar).postgain(1)

ring: note(part({
  C: "<e1 [~ d2] a1 [~ b1]>",
  G: "<f#1 a1 c#2 b1>",
  F: 'C',
  N: "<e1 ~!3>",
  X: 'C',
})).s("ot_ring").withHap(mute(7)).gain(level(1.245, {G: 0.25})).layer((x) => x.n(irand(3)).pan(0.136), (x) => x.n(irand(3).add(1).mod(3)).pan(0.864).nudge(.003)).orbit(BUS.guitar).postgain(1)

edge: note(part({
  A: "<~!2 [~ ~ ~ ~ ~ ~ ~ c#2] [~ ~ a1 ~ ~ ~ ~ a1]>",
  I: "<[~ e1 ~@7 e1 ~@4 e1 ~] [~ b1 ~@7 b1 ~@4 b1 ~] [~ c#2 ~@7 c#2 ~@4 c#2 ~] [~ ~ a1 ~ ~ ~ ~ a1]>",
  C: "<[~@9 e1 ~@6] [~ d2 ~@2 d2 ~@11] [~@4 a1 ~@4 a1 ~@2 a1 ~@3] [~ ~ ~ b1]>",
  P: "<e2 ~!3>",
  M2: `<
    [e1 ~@2 e1 ~@2 e1 ~ e1 ~@2 e1 ~@2 e1 ~]
    [b1 ~@2 b1 ~@2 b1 ~ b1 ~@2 b1 ~@2 b1 ~]
    [c#1 ~@2 c#1 ~@2 c#1 ~ c#1 ~@2 c#1 ~@2 c#1 ~]
    [a1 ~@2 a1 ~@2 a1 ~ a1 ~@2 a1 ~@2 a1 ~]
  >`,
  P2: `<
    [[e1,e2] ~@2 e1 ~@2 e1 ~ e1 ~@2 e1 ~@2 e1 ~]
    [b1 ~@2 b1 ~@2 b1 ~ b1 ~@2 b1 ~@2 b1 ~]
    [c#1 ~@2 c#1 ~@2 c#1 ~ c#1 ~@2 c#1 ~@2 c#1 ~]
    [a1 ~@2 a1 ~@2 a1 ~ a1 ~@2 a1 ~@2 a1 ~]
  >`,
  H: `<
    [e2 ~ ~ e2 e2 e2 ~ ~]
    [f#2 f#2 f#2 ~ ~ f#2 f#2 f#2]
    [f#2 f#2 ~ ~ f#2 f#2 f#2 a1]
    [f#2 ~ b1 f#2 f#2 ~ ~ b1]
  >`,
  F: `<
    [e2 ~@5 e2 ~ e2 e1 ~@2 e2 ~ e2 ~]
    [f#2 d2 ~@2 d2 ~ f#2 ~ f#2 ~@3 f#2 ~ f#2 ~]
    [f#2 ~@3 a1 ~ f#2 ~ f#2 a1 ~@2 a1 ~ f#2 ~]
    [f#2 f#2 f#2 f#2 f#2 ~ b1 f#2]
  >`,
  N: "<[e2 b1 ~ b1 ~ b1 ~ b1] [~ a1 ~ a1 ~ a1 ~ a1] [~ e2 ~ e2 ~ e2 ~ e2] [~ f#2 ~ f#2 ~ f#2 ~ f#2]>",
  X: 'F',
})).s("ot_palm").gain(level(0.8061, {A: 1.3, C: 1.3, I: 1.3, N: 0.9})).layer((x) => x.n(irand(3)).pan(0.136), (x) => x.n(irand(3).add(1).mod(3)).pan(0.864).nudge(.003)).orbit(BUS.edge).postgain(1)

bass: note(part({
  A: `<
    [e1 e1@2 e1@2 e1 e1@2 e1@2 e1 e1@2 e1@2 e1]
    [b1@2 b1@2 b1 b1@2 b1@2 b1 b1@2 b1@2 b1@2]
    [c#2@2 c#2 c#2@2 c#2@2 c#2 c#2@2 c#2@2 c#2 c#2@3]
    [a1 a1@2 a1@3 a1@2 a1 a1@2 a1@2 a1@3]
  >`,
  I: `<
    [e1@6 e1@2 e1@5 e1@3]
    [b1@6 b1@2 b1@5 b1@3]
    [c#2@6 c#2@2 c#2@5 c#2@3]
    [a1 a1@2 a1@3 a1@2 a1 a1@2 a1@2 a1@3]
  >`,
  C: `<
    [e1@6 e1@2 e1@3 e1 e1@2 e1@2]
    [d2@3 d2@3 d2 d2 d2@4 d2@2 d2@2]
    [a1@3 a1@3 a1@2 a1@3 a1@3 a1@2]
    [b1@2 b1 b1 b1@2 b1@2 b1@3 b1@3 b1 b1]
  >`,
  P: "<[e1 ~ ~ e1 e1 ~ ~ e1] [b1 ~ ~ b1 b1 ~ ~ b1] [c#1 ~ ~ c#1 c#1 ~ ~ c#1] [a1 ~ ~ a1 a1 ~ ~ a1]>",
  M: 'P',
  K: 'P',
  U: "<e1 b1 c#1 a1>",
  G: "<f#1*2 a1*2 c#2*2 b1*2>",
  Y: 'P',
  H: `<
    [e1 e1@2 e1@2 e1 e1@2 e1@2 e1 e1@2 e1@2 e1]
    [d2@2 d2@2 d2 d2@2 d2@2 d2 d2@2 d2@2 d2@2]
    [a1@2 a1 a1@2 a1@2 a1 a1@2 a1@2 a1 a1@3]
    [b1 b1@2 b1@3 b1@2 b1 b1@2 b1@2 b1@3]
  >`,
  F: 'C',
  N: `<
    [e1@2 ~ b1@2 ~ e2@2 e1@2 ~ e2@2 ~ b1@2]
    [d1@2 ~ a1@2 ~ d2@2 d1@2 ~ d2@2 ~ a1@2]
    [a1@2 ~ e2@2 ~ a2@2 a1@2 ~ a2@2 ~ e2@2]
    [b1@2 ~ f#2@2 ~ b2@2 b1@2 ~ b2@2 ~ f#2@2]
  >`,
  X: 'C',
})).s("ot_bass").gain(level(0.9, {G: 0.3, K: 0.7, M: 0.7, N: 1.1, P: 0.7, Y: 0.7})).velocity("[1 1 1 1 1.2 1 1 1]*2").layer((x) => x.orbit(BUS.bass), (x) => x.orbit(BUS.pulse).mul(gain(0.353))).postgain(1)

drums: s(part({
  A: `<
    [ot_kick ~@2 ot_kick ot_snare ~ ot_kick ot_rimsnare ot_kick ~@2 ot_kick ot_snare ~@3]
    [ot_kick ~ ot_kick ~ ot_snare ~ ot_kick ot_rimsnare ~ ot_kick ot_kick ~ ot_snare ~ ot_kick ~]
    [ot_kick ~@2 ot_kick ot_snare ~ ot_kick ot_rimsnare ot_kick ~ ot_kick ~ ot_snare ot_kick ~@2]
    [ot_kick ~@2 ot_kick ot_snare ~@2 [ot_kick,ot_rimsnare] ot_kick ~@2 ot_kick ot_snare ~ ot_kick ~]
  >`,
  I: `<
    [ot_kick ~@2 ot_kick ~@2 ot_kick ot_rimsnare ot_snare ~ ot_kick ~@3 ot_kick ~]!3
    [ot_kick ~ ~ ot_kick ot_snare ot_kick ~ ~]
  >`,
  C: `<
    [ot_kick ~@3 [ot_kick,ot_snare] ~@2 ot_rimsnare ot_kick ~@3 [ot_kick,ot_snare] ~@3]
    [ot_kick ~@3 [ot_kick,ot_snare] ~ ot_kick ot_rimsnare ot_kick ~@3 [ot_kick,ot_snare] ~ ot_kick ~]
  >`,
  P: 'A',
  M: `<
    [ot_kick ~@2 ot_kick ot_snare ~ ot_kick ot_rimsnare ot_kick ~@2 ot_kick ot_snare ~@3]
    [ot_kick ~ ot_kick ~ ot_snare ~ ot_kick ot_rimsnare ~ ot_kick ot_kick ~ ot_snare ~ ot_kick ~]
    [ot_kick ~@2 ot_kick ot_snare ~ ot_kick ot_rimsnare ot_kick ~ ot_kick ~ ot_snare ot_kick ~@2]
    [ot_kick ~@2 ot_kick ot_snare ~@2 [ot_rimsnare,ot_kick] ot_kick ~@2 ot_kick ot_snare ~ ot_kick ~]
  >`,
  K: 'M',
  U: "ot_kick ~ ~ ot_kick ot_snare ot_kick ~ ~",
  G: 'U',
  P2: 'M',
  Y: 'M',
  H: `<
    [~@3 ot_kick ot_snare ~ ot_kick ot_rimsnare ot_kick ~@2 ot_kick ot_snare ~@3]
    [ot_kick ~ ot_kick ~ ot_snare ~ ot_kick ot_rimsnare ~ ot_kick ot_kick ~ ot_snare ~ ot_kick ~]
    [ot_kick ~@2 ot_kick ot_snare ~ ot_kick ot_rimsnare ot_kick ~ ot_kick ~ ot_snare ot_kick ~@2]
    [ot_kick ~@2 ot_kick ot_snare ~@2 [ot_rimsnare,ot_kick] ot_kick ~@2 ot_kick ot_snare ~ ot_kick ~]
  >`,
  F: 'C',
  N: 'C',
  X: 'C',
})).gain(level(0.7205, {C: 1.15, F: 1.15, N: 1.15, X: 1.15})).fmap(byDrum({ot_kick: 1, ot_rimsnare: 0.25, ot_snare: 1.19})).velocity("[1.3 1 1 1 1 1 1 1 1.15 1 1 1 1 1 1 1]").layer((x) => x.orbit(BUS.kit), (x) => x.orbit(BUS.pulse).mul(gain(0.194))).postgain(1)

cymbals: s(part({
  A: `<
    [[ot_crash2,ot_hat] ot_halfhat ot_hat ot_halfhat ot_hat ot_halfhat ot_hat ot_halfhat]
    [ot_hat ot_halfhat ot_hat ot_halfhat ot_hat ot_halfhat ot_hat ot_halfhat]!3
  >`,
  I: `<
    [[ot_hat,ot_crash2] ot_hat ot_hat ot_hat ot_hat ot_hat [ot_hat,ot_halfhat] ot_hat]
    [ot_hat ot_hat ot_hat ot_hat ot_hat ot_hat [ot_halfhat,ot_hat] ot_hat]!2
    ot_hat*8
  >`,
  C: 'A',
  P: 'A',
  M: `<
    [[ot_hat,ot_crash2] ot_halfhat ot_hat ot_halfhat ot_hat ot_halfhat ot_hat ot_halfhat]
    [ot_hat ot_halfhat ot_hat ot_halfhat ot_hat ot_halfhat ot_hat ot_halfhat]!3
  >`,
  M2: 'A',
  K: 'A',
  U: "<[[ot_hat,ot_crash2] ot_hat ot_hat ot_hat ot_hat ot_hat ot_hat ot_hat] ot_hat*8!3>",
  G: "ot_hat*8",
  Y: 'M',
  H: `<
    [ot_crash2 ot_halfhat ot_hat ot_halfhat ot_hat ot_halfhat ot_hat ot_halfhat]
    [ot_hat ot_halfhat ot_hat ot_halfhat ot_hat ot_halfhat ot_hat ot_halfhat]!3
  >`,
  C2: 'M',
  F: 'M',
  N: 'A',
  X: 'A',
})).gain(level(0.1589, {G: 1.25})).fmap(byDrum({ot_crash2: 1.52, ot_halfhat: 1.5, ot_hat: 1})).pan(0.393).orbit(BUS.cym).postgain(1)

blast: s(part({
  A: `<
    [~@2 ot_bell ~ ot_rimsnare ~ ot_bell ~@3 ot_bell ~ ot_rimsnare ~ ot_bell ot_rimsnare]!3
    [~@2 ot_bell ~ ot_rimsnare ~ ot_bell ~@3 ot_bell ~ ot_rimsnare ot_tomhi [ot_tommid,ot_bell] [ot_tomlow,ot_rimsnare]]
  >`,
  I: `<
    [~ ot_bell ~ ot_bell ot_rimsnare ot_bell ~ ot_bell]!3
    [~@2 ot_bell ~@3 ot_bell ~ ot_rimsnare ~ ot_bell ~@2 ot_tomhi [ot_tommid,ot_bell] ot_tomlow]
  >`,
  C: 'A',
  P: 'A',
  M: 'A',
  K: 'A',
  U: 'I',
  G: 'I',
  Y: 'A',
  H: 'A',
  F: 'A',
  N: 'A',
  X: 'A',
})).gain(level(0.253)).fmap(byDrum({ot_bell: 1, ot_rimsnare: 1.57, ot_tomhi: 2.71, ot_tomlow: 3.43, ot_tommid: 3.06})).velocity("[1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 0.85]").pan(0.586).orbit(BUS.blast).postgain(1)

air: s(part({
  A: "<subdrop ~!2 [~ ~ ~ ~ ~ swell168 ~ ~]>",
  I: "<~!3 [~ ~ ~ ~ ~ swell168 ~ ~]>",
  C: 'A',
  G: 'I',
  H: 'A',
  F: 'A',
  X: 'I',
})).gain(level(1.438)).fmap(byDrum({subdrop: 1.98, swell168: 1})).pan(0.463).orbit(BUS.air).postgain(1)

waves: s(part({
  A: "<ocean ~ ~ ~>",
  G: "<ocean ~ ~ ~>",
})).gain(1.6).orbit(BUS.air).postgain(1)

scene: s('ot_scene').n(arrange(...FORM.map((name, i) => [4, pure(i)])))

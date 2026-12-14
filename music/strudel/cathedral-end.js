setcpm(132 / 4)
samples('./audio/strudel.json')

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
const level = (layers, sections = {}) => arrange(...FORM.map((name) => [4, pure(layers[layerOf(name)] * (lookup(sections, name) ?? 1))]))
const byDrum = (levels) => (value) => ({...value, gain: value.gain * (levels[value.s] ?? 1)})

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
})).s("pulse").pw(0.48).clip(.9).attack(.002).decay(.6).sustain(.3).release(.02).delay(0.15).delaytime(DOTTED_EIGHTH).delayfeedback(.33).gain(level({menu: 0.093, drive: 0.091, final: 0.101}, {A: 1.85, C: 1.85, D: 0.45, D2: 0.65, E: 1.15, H: 1.4, I: 1.85, V: 1.4, X: 1.85})).pan(0.43).postgain(1)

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
})).s("pulse").pw(0.48).clip(.9).attack(.002).decay(.6).sustain(.3).release(.02).delay(0.15).delaytime(DOTTED_EIGHTH).delayfeedback(.33).gain(level({menu: 0.055, drive: 0.054, final: 0.06}, {H: 0.75, T: 0.55, V: 0.75, Z: 0.5})).pan(0.74).postgain(1)

chipLow: note(part({
  C: "<[d4 c#4 a#3 ~] [e4 d4 g3 ~] [f#3 a#3 f#4 e4] [c#4 b3 ~ ~]>",
  C2: "<[d4 c#4 a#3 ~] [e4 d4 g3 ~] [f#3 a#3 f#4 e4] [c#4 b3 g3 e3]>",
  X: 'C2',
})).s("pulse").pw(0.48).clip(.9).attack(.002).decay(.6).sustain(.3).release(.02).delay(0.15).delaytime(DOTTED_EIGHTH).delayfeedback(.33).gain(level({menu: 0.079, drive: 0.077, final: 0.086})).pan(0.66).postgain(1)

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
})).s("pulse").pw(0.48).clip(.9).attack(.002).decay(.6).sustain(.3).release(.02).delay(0.15).delaytime(DOTTED_EIGHTH).delayfeedback(.33).gain(level({menu: 0.041, drive: 0.04, final: 0.045})).postgain(1)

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
})).s("sawtooth").lpf(1700).vib(4.7).vibmod(.41).attack(.004).release(.03).hpf(185).lpf(6800).pdecay(.03).delay(0.25).delaytime(DOTTED_EIGHTH).delayfeedback(.33).penv(part({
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
})).gain(level({menu: 0.071, drive: 0.138, final: 0.166}, {A: 0.8, B: 0.8, V: 0.8, Z: 0.15})).velocity("[1 1 1 1 0.8 1 1 1 1 1 1 1 0.7 1 1 1]").postgain(1)

scream: note(part({
  B: "<~ [~ ~ ~ ~ ~ d6 ~ ~] ~ [a#6 ~ ~ f#6 ~ ~ e6 ~]>",
  H: "<[d7 ~ ~ b6 ~ b6 ~ ~] [e7 ~ ~ b6 ~ ~ ~ ~] [~ ~ ~ b6 ~ ~ ~ ~] [c#7 ~ ~ a#6 ~ f#6 ~ ~]>",
  T: "<[~ ~ ~ f#6 ~ c#7 ~ ~] [~ ~ ~ d7 ~ a7 ~ ~] [~ ~ ~ b6 ~ f#7 ~ ~] [~ ~ ~ c#7 ~ g#7 ~ ~]>",
  C: "<[d7 ~ ~ b6 ~ b6 ~ ~] [~ ~ ~ b6 ~ ~ ~ ~] [f#6 ~ ~ b6 ~ ~ e7 ~] [~ ~ ~ a#6 ~ ~ ~ ~]>",
  Z: 'H',
  C2: "<[d7 ~ ~ b6 ~ b6 ~ ~] [~ ~ ~ b6 ~ ~ ~ ~] [f#6 ~ ~ b6 ~ ~ e7 ~] [~ ~ ~ a#6 ~ f#6 e6 ~]>",
})).s("sawtooth").lpf(1700).vib(4.7).vibmod(.41).attack(.004).release(.03).hpf(185).lpf(6800).penv(-7).pdecay(.03).delay(0.15).delaytime(DOTTED_EIGHTH).delayfeedback(.33).gain(level({menu: 0, drive: 0, final: 0.097}, {Z: 0.15})).pan(0.71).postgain(1)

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
})).s("gm_church_organ:3").delay(0.15).delaytime(DOTTED_EIGHTH).delayfeedback(.33).gain(level({menu: 0.02, drive: 0.02, final: 0.022}, {B: 2.75, C: 1.3, C2: 1.6, G: 2.75, H: 1.2, I: 1.6, T: 2.75, V: 2.75, Z: 0.8})).velocity("[0.7 1 1 1 1.1 1 1 1 1.1 1 1 1 1.1 1 1 1]").pan(0.59).postgain(1)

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
})).s("cleangtr").delay(0.25).delaytime(DOTTED_EIGHTH).delayfeedback(.33).gain(level({menu: 0.083, drive: 0.08, final: 0.076}, {E: 2, G: 2.75, I: 2.75, Z: 0.65})).velocity("[1.25 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1]").postgain(1)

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
})).s("triangle").lpf(1800).attack(.13).release(.31).gain(level({menu: 0.014, drive: 0.013, final: 0.012}, {Z: 0.65})).pan(0.61).postgain(1)

rhodes: note(part({
  E: `<
    [b4 ~ ~ a#4 b4 ~ f#4 ~]
    [d5 ~ c#5 b4 f#4 ~ d4 ~]
    [e4 f#4 g4 ~ b4 ~ g4 f#4]
    [a#4 ~ g4 f#4 ~ ~ e4 c#4]
  >`,
  D2: `<
    [b3 ~ ~ a#3 b3 ~ f#3 ~]
    [g3 ~ ~ f#3 e3 d3 ~ ~]
    [e3 f#3 g3 ~ b3 ~ g3 f#3]
    [a#3 ~ g3 f#3 ~ ~ ~ ~]
  >`,
  C2: `<
    [d5 ~ c#5 b4 a#4 b4 ~ ~]
    [e5 ~ d5 b4 g4 ~ ~ e4]
    [f#4 g4 a#4 b4 f#5 ~ e5 d5]
    [c#5 ~ b4 a#4 g4 f#4 e4 c#4]
  >`,
})).s("gm_epiano1:1").delay(0.25).delaytime(DOTTED_EIGHTH).delayfeedback(.33).gain(level({menu: 0.074, drive: 0.071, final: 0.067}, {D2: 0.6, E: 1.55})).postgain(1)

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
})).s("gm_french_horn:1").delay(0.25).delaytime(DOTTED_EIGHTH).delayfeedback(.33).gain(level({menu: 0.085, drive: 0.082, final: 0.078}, {D: 0.4, E: 1.1, Z: 0.45})).postgain(1)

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
})).s("leadgtr").clip(1).decay(1).sustain(.4).room(.3).delay(0.22).delaytime(DOTTED_EIGHTH).delayfeedback(.33).gain(level({menu: 0.033, drive: 0.063, final: 0.089}, {A: 0.75, B: 0.75, C: 0.75, D: 0.9, E: 0.9, G: 0.65, H: 0.75, I: 0.7, T: 0.75, V: 0.85, X: 0.75})).velocity("[1.15 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1]").postgain(1)

riff: note(part({
  I: `<
    [~@18 b0@5 ~ b0@5 ~@10 b0@5 ~@3 g1]
    [~@18 g1@5 ~ g1@5 ~@10 g1@5 ~@3 e1]
    [~@18 e1@5 ~ e1@5 ~@10 e1@5 ~@3 f#1]
    [~@4 f#1@2 ~ f#1 f#1@2 ~ f#1@2 f#1 f#1@2]
  >`,
  G: "<d1*2 a1*2 g1*2 [f#1@6 ~@18 f#1@5 ~@18 b0]>",
  A: `<
    [~@12 b0@5 ~ b0@5 ~ b0@5 ~@7 b0@3 b0@5 ~@3 g1]
    [~@12 g1@3 g1@5 ~@7 g1@5 ~@4 g1@5 ~ g1@5 e1]
    [~@6 e1@5 ~@7 e1@5 ~ e1@5 ~ e1@5 ~@7 e1@5 f#1]
    [~@12 f#1@5 ~@4 f#1@3 f#1@5 ~@4 f#1@5 ~ f#1@3 f#1@5 d1]
  >`,
  B: `<
    [~@12 d1@3 d1@5 ~@7 d1@5 ~@4 d1@5 ~ d1@5 a1]
    [~@6 a1@5 ~@7 a1@5 ~ a1@5 ~ a1@5 ~@7 a1@5 g1]
    [~@12 g1@5 ~@4 g1@3 g1@5 ~@4 g1@5 ~ g1@3 g1@5 f#1]
    [~@12 f#1@5 ~ f#1@5 ~ f#1@5 ~@7 f#1@3 f#1@5 ~@3 g1]
  >`,
  H: `<
    [~@12 g1@5 ~ g1@5 ~ g1@5 ~@7 g1@3 g1@5 ~@3 e1]
    [~@12 e1@3 e1@5 ~@7 e1@5 ~@4 e1@5 ~ e1@5 b0]
    [~@6 b0@5 ~@7 b0@5 ~ b0@5 ~ b0@5 ~@7 b0@5 f#1]
    [~@12 f#1@5 ~@4 f#1@3 f#1@5 ~@4 f#1@5 ~ f#1@3 f#1@5 b0]
  >`,
  V: `<
    [~@12 b0@5 ~ b0@5 ~ b0@5 ~@7 b0@3 b0@5 ~@3 g1]
    [~@12 g1@3 g1@5 ~@7 g1@5 ~@4 g1@5 ~ g1@5 e1]
    [~@6 e1@5 ~@7 e1@5 ~ e1@5 ~ e1@5 ~@7 e1@5 f#1]
    [~@12 f#1@5 ~@4 f#1@3 f#1@5 ~@4 f#1@5 ~ f#1@3 f#1@5 b0]
  >`,
  T: `<
    [~@6 b0@5 ~ b0@5 ~ f#1@5 ~ b0@5 ~ b0@5 ~ b0@5 ~ f#1@5 g1]
    [~@6 g1@5 ~ g1@5 ~ d2@5 ~ g1@5 ~ g1@5 ~ g1@5 ~ d2@5 e1]
    [~@6 e1@5 ~ e1@5 ~ b1@5 ~ e1@5 ~ e1@5 ~ e1@5 ~ b1@5 f#1]
    [~ f#1 f#1 c#2 f#1 f#1 f#1 c#2]
  >`,
  C: `<
    [g1@6 ~@12 g1@5 ~ g1@5 ~@4 g1@3 g1@5 ~ g1@5 e1]
    [~@3 e1@2 ~ e1 e1 e1@2 ~@2 e1@2 e1@2]
    [b0@6 ~@3 b0@5 ~@4 b0@5 ~ b0@5 ~@4 b0@5 ~@4 b0@5 f#1]
    [~@2 f#1 f#1 f#1@2 f#1@2 ~@3 f#1 ~@4]
  >`,
  Z: `<
    [g1@5 ~@7 g1@5 ~ g1@5 ~ g1@5 ~@7 g1@3 g1@5 ~@3 e1]
    [~@12 e1@3 e1@5 ~@7 e1@5 ~@4 e1@5 ~ e1@5 b0]
    [~@6 b0@5 ~@7 b0@5 ~ b0@5 ~ b0@5 ~@7 b0@5 f#1]
    [~@12 f#1@5 ~@4 f#1@3 f#1@5 ~@4 f#1@5 ~ f#1@3 f#1@5 d1]
  >`,
  B2: `<
    [~@12 d1@3 d1@5 ~@7 d1@5 ~@4 d1@5 ~ d1@5 a1]
    [~@6 a1@5 ~@7 a1@5 ~ a1@5 ~ a1@5 ~@7 a1@5 g1]
    [~@12 g1@5 ~@4 g1@3 g1@5 ~@4 g1@5 ~ g1@3 g1@5 f#1]
    [~@4 f#1@2 f#1@2 f#1@2 ~@2 f#1 f#1@2 ~]
  >`,
  C2: `<
    [g1@6 ~@12 g1@5 ~ g1@5 ~@4 g1@3 g1@5 ~ g1@5 e1]
    [~@3 e1@2 ~ e1 e1 e1@2 ~@2 e1@2 e1@2]
    [b0@6 ~@3 b0@5 ~@4 b0@5 ~ b0@5 ~@4 b0@5 ~@4 b0@5 f#1]
    [~@2 f#1 f#1 f#1@2 f#1@2 f#1@2 ~ f#1@2 ~ f#1 f#1]
  >`,
  X: `<
    [g1@6 ~@12 g1@5 ~ g1@5 ~@4 g1@3 g1@5 ~ g1@5 e1]
    [~@3 e1@2 ~ e1 e1 e1@2 ~@2 e1@2 e1@2]
    [b0@6 ~@3 b0@5 ~@4 b0@5 ~ b0@5 ~@4 b0@5 ~@4 b0@5 f#1]
    [b0@2 f#1 f#1 f#1@2 f#1@2 f#1@2 ~ f#1@2 ~ f#1 f#1]
  >`,
})).s("bassvi_palm").clip(1).decay(0.4).sustain(0).gain(level({menu: 0.569, drive: 1.11, final: 1.25}, {G: 0.3})).velocity("[1.15 1 1 1]*4").layer(x => x.n(0).pan(.05), x => x.n(1).pan(.95)).postgain(1)

ring: note(part({
  I: "<~!3 [~@47 d1]>",
  G: "<[~@47 a1] [~@47 g1] [~@47 f#1] ~>",
  T: "<~!3 [~@47 g1]>",
  C: "<~ [~@24 e1@12 ~@11 b0] ~ [~@24 f#1@8 ~@15 g1]>",
  E: "<[~@47 d1] [~@30 d1@12 ~@5 e1] [~@24 e1@15 ~@8 f#1] [~ f#1]>",
  W: "<[g1@2 ~ g1@2 g1@2 ~] ~!3>",
  B2: 'T',
  C2: "<~ [~@24 e1@12 ~@11 b0] ~ [~@24 f#1@9 ~@14 g1]>",
  X: "<~ [~@24 e1@12 ~@11 b0] ~ [~ f#1]>",
})).s("bassvi_ring").clip(1).decay(3).sustain(0).gain(level({menu: 0.284, drive: 0.838, final: 0.987}, {E: 0.65, G: 0.25, I: 0.25, W: 1.15})).layer(x => x.n(0).pan(.05), x => x.n(1).pan(.95)).postgain(1)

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
    [~@3 f#1@3 ~@9 f#1@3 ~@9 f#1@3 ~@17 d2]
  >`,
  B: `<
    [~@3 d1@3 ~@6 d2@4 ~@2 d1@3 ~@9 d1@3 ~@3 d2@4 ~@2 d2@4 ~ f#2]
    [~@6 f#2@4 ~@8 f#2@4 ~@2 f#2@4 ~@2 f#2@4 ~@8 f#2@4 ~ f#2, ~@3 a1 ~@7 a1 ~@4]
    [~@3 g1@3 ~@6 f#2@4 ~@8 f#2@4 ~@14 f#2@4 ~ f#2, ~@5 g1 ~@3 g1 ~@6]
    [~@3 f#1@3 ~@6 f#2@4 ~@2 f#2@4 ~@2 f#2@4 ~@8 f#2@4 ~@2 f#1@3 ~@2 f#2, ~@9 f#1 ~@6]
  >`,
  H: `<
    [~@3 g1@3 ~@6 f#2@4 ~@2 f#2@4 ~@2 f#2@4 ~@8 f#2@4 ~@2 g1@3 ~@2 e2, ~@9 g1 ~@6]
    [~@3 e1@3 ~@6 e2@4 ~@2 e1@3 ~@9 e1@3 ~@3 e2@4 ~@2 e2@4 ~ b1]
    [~@6 b1@4 ~@8 b1@4 ~@2 b1@4 ~@2 b1@4 ~@8 b1@4 ~ f#2, ~@3 b0 ~@7 b0 ~@4]
    [~ f#1 ~@2 f#2 ~@3 f#2 ~@5 f#2 ~, ~@5 f#1 ~@3 f#1 ~@6]
  >`,
  V: `<
    [~ b0 ~@7 b0 ~@4 b0 ~]
    [~ g1 ~@4 g1 ~@3 g1 ~@5]
    [~@3 e1 ~@7 e1 ~@4]
    [~@3 f#1@3 ~@9 f#1@3 ~@9 f#1@3 ~@17 b1]
  >`,
  T: `<
    [~@6 b1@4 ~@2 b1@4 ~@2 f#2@4 ~@2 b1@4 ~@2 b1@4 ~@2 b1@4 ~@2 f#2@4 ~ f#2]
    [~@6 f#2@4 ~@2 f#2@4 ~@2 f#2@4 ~@2 f#2@4 ~@2 f#2@4 ~@2 f#2@4 ~@2 f#2@4 ~ e2]
    [~@6 e2@4 ~@2 e2@4 ~@2 f#2@4 ~@2 e2@4 ~@2 e2@4 ~@2 e2@4 ~@2 f#2@4 ~ f#2]
    [~ f#2 f#2 f#2 f#2 f#2 f#2 f#2]
  >`,
  C: "<[~@9 g1 ~@6] [~ e1 ~@2 e1 ~@11] [~@4 b0 ~@4 b0 ~@2 b0 ~@3] ~>",
  W: "<[g1@2 ~ g1@2 g1@2 ~] ~!3>",
  Z: `<
    [f#2@4 ~@8 f#2@4 ~@2 f#2@4 ~@2 f#2@4 ~@8 f#2@4 ~@2 g1@3 ~@2 e2, ~ g1 ~@7 g1 ~@6]
    [~@3 e1@3 ~@6 e2@4 ~@2 e1@3 ~@9 e1@3 ~@3 e2@4 ~@2 e2@4 ~ b1]
    [~@6 b1@4 ~@8 b1@4 ~@2 b1@4 ~@2 b1@4 ~@8 b1@4 ~ f#2, ~@3 b0 ~@7 b0 ~@4]
    [~@3 f#1@3 ~@6 f#2@4 ~@8 f#2@4 ~@14 f#2@4 ~ d2, ~@5 f#1 ~@3 f#1 ~@6]
  >`,
  B2: `<
    [~@3 d1@3 ~@6 d2@4 ~@2 d1@3 ~@9 d1@3 ~@3 d2@4 ~@2 d2@4 ~ f#2]
    [~@6 f#2@4 ~@8 f#2@4 ~@2 f#2@4 ~@2 f#2@4 ~@8 f#2@4 ~ f#2, ~@3 a1 ~@7 a1 ~@4]
    [~@3 g1@3 ~@6 f#2@4 ~@8 f#2@4 ~@14 f#2@4 ~ f#2, ~@5 g1 ~@3 g1 ~@6]
    [~ f#1 ~@2 f#2 ~ f#2 ~ f#2 ~@3 f#2 ~ f#1 ~, ~@9 f#1 ~@6]
  >`,
  C2: "<[~@9 g1 ~@6] [~ e1 ~@2 e1 ~@11] [~@4 b0 ~@4 b0 ~@2 b0 ~@3] [~@36 f#1@3 ~@8 f#2]>",
  X: `<
    [~@18 f#2@4 ~@2 f#2@4 ~@8 f#2@4 ~@2 f#2@4 ~ e2, ~@9 g1 ~@6]
    [~@3 e1@3 ~@6 e1@3 ~@3 e2@4 ~@2 e2@4 ~@8 e2@4 ~@2 e2@4 ~ b1]
    [~@12 b0@3 ~@3 b1@4 ~@2 b1@4 ~@8 b0@3 ~@3 b1@4 ~ f#2, ~@9 b0 ~@6]
    [~ f#2 f#2 f#2 f#2 ~ f#1 f#2]
  >`,
})).s("bassvi_palm").clip(1).decay(0.4).sustain(0).gain(level({menu: 0, drive: 0.043, final: 0.718}, {A: 1.3, C: 1.3, I: 1.3, V: 1.3, W: 0.7})).velocity("[0.9 1.2 0.9 1.2 0.9 1.2 0.9 1 0.9 0.9 0.9 1.2 0.9 1 0.9 1]").layer(x => x.n(0).pan(.05), x => x.n(1).pan(.95)).postgain(1)

chug: note(part({
  W: `<
    [~@47 e1]
    [~@9 e1@4 ~@5 e1@5 ~@7 e1@4 ~@5 e1@4 ~@4 d1]
    [~@9 d1@4 ~@5 d1@5 ~@7 d1@3 d1@4 ~@5 d1@4 ~ f#1]
    [~@3 f#1 ~@2 f#1@2 ~@2 f#1 f#1 ~@4]
  >`,
  D: `<
    [b0@5 ~@4 b0@4 ~@5 b0@5 ~@7 b0@4 ~@8 b0@4 ~ b0, ~@11 b0 ~@4]
    [~@9 b0@4 ~@5 b0@5 ~@7 b0@4 ~@5 d1@4 ~@4 b0]
    [~@9 b0@4 ~@5 b0@5 ~@7 b0@4 ~@8 b0@4 ~ b0, ~@11 b0 ~@4]
    [~@9 b0@4 ~@5 b0@5 ~@7 b0@4 ~@8 c1@4 ~ b0, ~@11 b0 ~@4]
  >`,
  D2: `<
    [~@9 b0@4 ~@5 b0@5 ~@7 b0@4 ~@8 b0@4 ~ b0, ~@11 b0 ~@4]
    [~@9 b0@4 ~@5 b0@5 ~@7 b0@4 ~@5 d1@4 ~@4 b0]
    [~@9 b0@4 ~@5 b0@5 ~@7 b0@4 ~@8 b0@4 ~ b0, ~@11 b0 ~@4]
    [~@3 b0 ~@2 b0@2 ~@8]
  >`,
})).s("chug").clip(1).decay(0.45).sustain(0).gain(level({menu: 0.818, drive: 1.51, final: 2.2})).layer(x => x.n(0).pan(.05), x => x.n(1).pan(.95)).postgain(1)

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
})).s("synthbass").clip(1).lpf(1300).gain(level({menu: 0.142, drive: 0.195, final: 0.195}, {D: 1.35, E: 0.9, G: 0.3, T: 1.1, W: 1.35})).velocity("[1.15 1 1 1]*4").postgain(1)

drums: s(part({
  I: `<
    [powerkick ~ ~ powerkick [powersnare,powerkick] ~ ~ ~]
    [powerkick ~@17 powerkick ~@5 [powersnare,powerkick] ~@22 powerkick]
    [~@6 powerkick ~ [powerkick,powersnare] ~@4 powerkick ~@2]
    [powerkick ~@3 powerkick ~@2 powerkick [powerkick,powersnare] ~@2 powerkick powersnare [tomhi,powerkick] [tommid,powerkick] tomlow]
  >`,
  G: `<
    ~!3
    [powerkick ~@23 [powerkick,powersnare] ~@11 powersnare ~@2 tomhi ~@2 tommid ~@2 tomlow ~ powerkick]
  >`,
  A: `<
    [~@3 powerkick ~@2 powerkick ~@2 powerkick ~@2 powerkick ~@5 powerkick ~@5 [powersnare,powerkick] ~@2 powerkick ~@2 powerkick ~@2 powerkick ~@2 powerkick ~@2 powerkick ~@7 powerkick]
    [~@12 powerkick ~@2 powerkick ~@8 powersnare ~@2 powerkick ~@8 powerkick ~@5 powerkick ~@4 powerkick]
    [~@3 powerkick ~@2 powerkick ~@2 powerkick ~@8 powerkick ~@5 [powerkick,powersnare] ~@2 powerkick ~@2 powerkick ~@2 powerkick ~@8 powerkick ~@4 powerkick]
    [~@12 powerkick ~@8 powerkick ~@2 [powerkick,powersnare] ~@8 powerkick ~@2 powersnare ~@2 [tomhi,powerkick] ~@2 [tommid,powerkick] ~@2 tomlow ~ powerkick]
  >`,
  B: `<
    [~@3 powerkick ~@2 powerkick ~@2 powerkick ~@2 [powerkick,powersnare] ~@2 powerkick ~@2 powerkick ~@2 powerkick ~@2 powerkick ~@2 powerkick ~@2 powerkick ~@2 powerkick ~@2 [powerkick,powersnare] ~@2 powerkick ~@2 powerkick ~@2 powerkick ~ powerkick]
    [~@3 [powerkick,powersnare] ~@2 powerkick ~@2 [powersnare,powerkick] ~@2 powerkick ~@2 [powersnare,powerkick] ~@2 powerkick ~@2 [powersnare,powerkick] ~@2 powerkick ~@2 [powersnare,powerkick] ~@2 powerkick ~@2 [powersnare,powerkick] ~@2 powerkick ~@2 [powerkick,powersnare] ~@2 powerkick ~@2 [powersnare,powerkick] ~ powerkick]
    [~@3 powerkick ~@2 powerkick ~@2 powerkick ~@2 [powerkick,powersnare] ~@2 powerkick ~@2 powerkick ~@2 powerkick ~@2 powerkick ~@2 powerkick ~@2 powerkick ~@2 powerkick ~@2 [powersnare,powerkick] ~@2 powerkick ~@2 powerkick ~@2 powerkick ~ powerkick]
    [~@3 [powersnare,powerkick] ~@2 powerkick ~@2 [powerkick,powersnare] ~@2 powerkick ~@2 [powerkick,powersnare] ~@2 powerkick ~@2 [powersnare,powerkick] ~@2 powerkick ~@2 [powersnare,powerkick] ~@2 powerkick ~@2 [powerkick,powersnare] ~@2 [powerkick,powersnare] ~@2 [powersnare,tomhi,powerkick] ~@2 [tommid,powerkick] ~@2 [powerkick,tomlow,powersnare] ~ powerkick]
  >`,
  H: `<
    [~@3 powerkick ~@2 powerkick ~@2 powerkick ~@2 powerkick ~@5 powerkick ~@5 [powersnare,powerkick] ~@2 powerkick ~@2 powerkick ~@2 powerkick ~@2 powerkick ~@2 powerkick ~@7 powerkick]
    [~@12 powerkick ~@2 powerkick ~@8 powersnare ~@2 powerkick ~@8 powerkick ~@5 powerkick ~@4 powerkick]
    [~@3 powerkick ~@2 powerkick ~@2 powerkick ~@8 powerkick ~@5 [powersnare,powerkick] ~@2 powerkick ~@2 powerkick ~@2 powerkick ~@8 powerkick ~@4 powerkick]
    [~@4 powerkick ~@2 powerkick [powersnare,powerkick] ~@2 powerkick powersnare [powerkick,tomhi] [powerkick,tommid] tomlow]
  >`,
  V: `<
    [powerkick ~@2 powerkick ~@2 powerkick ~@2 powerkick ~@2 powerkick ~@5 powerkick ~@5 [powersnare,powerkick] ~@2 powerkick ~@2 powerkick ~@2 powerkick ~@2 powerkick ~@2 powerkick ~@7 powerkick]
    [~@4 powerkick powerkick ~@2 powersnare powerkick ~@2 powerkick ~ powerkick ~]
    [powerkick ~@2 powerkick ~@2 powerkick ~@2 powerkick ~@8 powerkick ~@5 [powerkick,powersnare] ~@2 powerkick ~@2 powerkick ~@2 powerkick ~@8 powerkick ~@4 powerkick]
    [~@4 powerkick ~@2 powerkick [powersnare,powerkick] ~@2 powerkick powersnare [tomhi,powerkick] [tommid,powerkick] tomlow]
  >`,
  T: `<
    [powerkick powerkick powerkick powerkick powerkick ~ powerkick ~ [powerkick,powersnare] ~ powerkick powerkick powerkick ~ powerkick powerkick]
    [powerkick ~@2 [powerkick,powersnare] ~@2 powerkick ~@2 [powerkick,powersnare] ~@2 powerkick ~@2 [powerkick,powersnare] ~@2 powerkick ~@2 [powerkick,powersnare] ~@2 powerkick ~@5 powerkick snare ~@4 [powerkick,powersnare] ~@5 powerkick ~@5]
    [powerkick ~@2 [powerkick,powersnare] ~@2 powerkick ~@2 [powerkick,powersnare] ~@2 powerkick ~@2 [powersnare,powerkick] ~@2 powerkick ~@2 [powerkick,powersnare] ~@2 powerkick ~@2 [powerkick,powersnare] ~@2 powerkick ~@2 [powerkick,powersnare] ~@2 [powerkick,powersnare] ~@5 powerkick ~@2 powerkick ~ powerkick]
    [~@10 powerkick ~ powerkick ~@5 powerkick ~@5 [powerkick,powersnare] ~@5 powerkick ~@2 powerkick ~@2 [powersnare,powerkick] ~@2 tomhi ~@2 [powerkick,tommid] ~@2 tomlow ~@2]
  >`,
  C: `<
    [powerkick powerkick powerkick powerkick ~@2 powerkick ~ [powerkick,powersnare] powerkick powerkick powerkick powerkick ~ powerkick ~]
    [powerkick ~@8 powerkick ~@8 powerkick ~@2 powerkick ~@2 [powerkick,powersnare] ~@11 powerkick ~@5 powerkick ~@4 powerkick]
    [~ powerkick powerkick powerkick ~@2 powerkick ~ [powerkick,powersnare] powerkick powerkick powerkick ~@2 powerkick ~]
    [powerkick ~@5 powerkick ~@2 powerkick ~@2 powerkick ~@5 powerkick ~@5 [powerkick,powersnare] ~@8 powerkick ~@2 powersnare ~ snare tomhi ~@2 tommid ~ tommid tomlow ~@2]
  >`,
  E: `<
    [china ~ ~ powerkick [powersnare,tomlow] powerkick ~ ~]
    [powerkick ~ ~ powerkick [powersnare,tomlow] powerkick ~ ~]
    [powerkick ~@17 powerkick ~@5 powersnare ~@5 powerkick ~@16 powerkick]
    [~@6 powerkick ~ powersnare ~ powerkick ~ powersnare tomhi tommid tomlow]
  >`,
  W: `<
    [powerkick ~@8 tommid ~@8 [powerkick,tomlow] ~@5 [tomlow,snare,powersnare] ~@5 powerkick ~@8 tomhi ~@2 tommid ~@4 [powerkick,tomlow]]
    [~@9 [powerkick,tommid] ~@8 [powerkick,tomlow] ~@5 [snare,powersnare] ~@5 powerkick ~@2 tomhi ~@5 powerkick ~@2 tommid ~@2 tomlow ~ powerkick]
    [tomlow ~@8 [tommid,powerkick] ~@8 [powerkick,tomlow] ~@5 [snare,powersnare] ~@5 powerkick ~@2 powerkick ~@2 powersnare ~@2 tomhi ~@2 [powerkick,tommid] ~@2 tomlow ~ tomlow]
    [powerkick powerkick powerkick [tommid,powerkick] powerkick powerkick [powerkick,tomlow] powerkick [snare,powersnare] [tomhi,powerkick] [powerkick,tommid] [tomlow,powerkick] ~@4]
  >`,
  D: `<
    [powerkick ~@2 powerkick ~@2 powerkick ~ [snare,powersnare] ~ powerkick powerkick ~@2 powerkick ~]
    [powerkick ~@2 powerkick ~@2 [powerkick,snare] ~ [snare,powersnare] ~ powerkick ~@2 powerkick ~@2]
    [powerkick ~@8 powerkick ~@8 powerkick ~@5 [snare,powersnare] ~@5 powerkick ~@2 powerkick ~@8 powerkick ~@4 powerkick]
    [~@9 powerkick ~@8 powerkick ~@5 [snare,powersnare] ~@5 powerkick ~@2 powerkick ~@8 powerkick ~@2 snare ~ powerkick]
  >`,
  D2: `<
    [~@9 powerkick ~@8 powerkick ~@5 [snare,powersnare] ~@5 powerkick ~@2 powerkick ~@8 powerkick ~@4 powerkick]
    [~@9 powerkick ~@8 [powerkick,snare] ~@5 [snare,powersnare] ~@5 powerkick ~@8 powerkick ~@7 powerkick]
    [~@9 powerkick ~@8 powerkick ~@5 [snare,powersnare] ~@5 powerkick ~@2 powerkick ~@8 powerkick ~@4 powerkick]
    [~@9 powerkick ~@8 powerkick ~@5 powerkick ~@2 powerkick ~@2 powerkick ~@2 powerkick ~@2 powerkick ~@2 powerkick ~@2 [tomlow,powersnare] ~@4 tomlow]
  >`,
  Z: `<
    [~@3 powerkick ~@2 powerkick ~@2 powerkick ~@2 powerkick ~@5 powerkick ~@5 [powerkick,powersnare] ~@2 powerkick ~@2 powerkick ~@2 powerkick ~@2 powerkick ~@2 powerkick ~@7 powerkick]
    [~@12 powerkick ~@2 powerkick ~@8 [powerkick,powersnare] ~@2 powerkick ~@2 powerkick ~@2 powerkick ~@2 powerkick ~@2 powerkick ~@2 powerkick ~@2 powerkick ~ powerkick]
    [~@3 [powerkick,powersnare] ~@2 powerkick ~@2 [powerkick,powersnare] ~@5 powersnare ~@2 powerkick ~@2 powersnare ~@2 [powersnare,powerkick] ~@2 powerkick ~@2 powerkick ~@2 powerkick ~@8 powerkick ~@4 powerkick]
    [~@12 powerkick ~@8 powerkick ~@2 [powersnare,powerkick] ~@8 powerkick ~@2 powersnare ~@2 [tomhi,powerkick] ~@2 [powerkick,tommid] ~@2 tomlow ~ powerkick]
  >`,
  B2: `<
    [~@3 powerkick ~@2 powerkick ~@2 powerkick ~@2 [powerkick,powersnare] ~@2 powerkick ~@2 powerkick ~@2 powerkick ~@2 powerkick ~@2 powerkick ~@2 powerkick ~@2 powerkick ~@2 [powersnare,powerkick] ~@2 powerkick ~@2 powerkick ~@2 powerkick ~ powerkick]
    [~@3 [powerkick,powersnare] ~@2 powerkick ~@2 [powerkick,powersnare] ~@2 powerkick ~@2 [powerkick,powersnare] ~@2 powerkick ~@2 [powerkick,powersnare] ~@2 powerkick ~@2 [powersnare,powerkick] ~@2 powerkick ~@2 [powersnare,powerkick] ~@2 powerkick ~@2 [powerkick,powersnare] ~@2 powerkick ~@2 [powerkick,powersnare] ~ powerkick]
    [~@3 powerkick ~@2 powerkick ~@2 powerkick ~@2 [powersnare,powerkick] ~@2 powerkick ~@2 powerkick ~@2 powerkick ~@2 powerkick ~@2 powerkick ~@2 powerkick ~@2 powerkick ~@2 [powerkick,powersnare] ~@2 powerkick ~@2 powerkick ~@2 powerkick ~ powerkick]
    [~@3 [powersnare,powerkick] ~@2 powerkick ~@2 [powersnare,powerkick] ~@2 powerkick ~@2 [powersnare,powerkick] ~@2 powerkick ~@2 [powerkick,powersnare] ~@2 powerkick ~@2 [powersnare,powerkick] ~@2 powerkick ~@2 [powersnare,powerkick] ~@2 [powerkick,powersnare] ~@2 [powerkick,tomhi,powersnare] ~@2 [tommid,powerkick] ~@2 [powerkick,tomlow,powersnare] ~ powerkick]
  >`,
  C2: `<
    [~@3 powerkick ~@2 powerkick ~@2 powerkick ~@8 powerkick ~@5 [powerkick,powersnare] ~@2 powerkick ~@2 powerkick ~@2 powerkick ~@2 powerkick ~@5 powerkick ~@4 powerkick]
    [~@9 powerkick ~@8 powerkick ~@2 powerkick ~@2 [powerkick,powersnare] ~@11 powerkick ~@5 powerkick ~@4 powerkick]
    [~@3 powerkick ~@2 powerkick ~@2 powerkick ~@8 powerkick ~@5 [powerkick,powersnare] ~@2 powerkick ~@2 powerkick ~@2 powerkick ~@8 powerkick ~@4 powerkick]
    [~@6 powerkick ~@2 powerkick ~@2 powerkick ~@5 powerkick ~@5 [powersnare,powerkick] ~@8 powerkick ~@2 powersnare ~@2 tomhi ~@2 [powerkick,tommid] ~@2 [tomlow,powerkick] ~ powerkick]
  >`,
  X: `<
    [~@3 powerkick ~@2 powerkick ~@2 powerkick ~@8 powerkick ~@5 [powerkick,powersnare] ~@2 powerkick ~@2 powerkick ~@2 powerkick ~@2 powerkick ~@5 powerkick ~@4 powerkick]
    [~@3 powerkick ~@2 powerkick powerkick [powerkick,powersnare] ~@3 powerkick ~ powerkick ~]
    [powerkick ~@2 powerkick ~@2 powerkick ~@2 powerkick ~@8 powerkick ~@5 [powerkick,powersnare] ~@2 powerkick ~@2 powerkick ~@2 powerkick ~@8 powerkick ~@4 powerkick]
    [~@2 powerkick powerkick powerkick ~ powerkick ~ [powerkick,powersnare] ~@2 powerkick powersnare tomhi [powerkick,tommid] [tomlow,powerkick]]
  >`,
})).gain(level({menu: 0.15, drive: 0.714, final: 0.786}, {E: 0.9, G: 1.2, I: 1.2})).fmap(byDrum({china: 0.28, powerkick: 1, powersnare: 0.92, snare: 0.38, tomhi: 0.63, tomlow: 0.8, tommid: 0.75})).velocity("[1.2 0.9 1 1 1.2 0.9 1 0.9 1.2 1 1 0.9 1.2 1 1 1]").postgain(1)

cymbals: s(part({
  I: `<
    [~@6 hat ~@5 hat ~@5 halfhat ~@5 hat ~@5 hat ~@5 hat ~@5 halfhat ~@4 hat]
    [~ hat hat halfhat hat hat hat halfhat]
    [hat hat hat halfhat hat hat hat halfhat]
    [hat ~@5 hat ~@5 hat ~@5 halfhat ~@5 hat ~@5 hat ~@5 hat ~@5 [crash2,halfhat] ~@4 ridebell]
  >`,
  G: `<
    ~
    ridebell
    [ridebell ~@46 ride]
    [~@6 ride ~@5 ride ~@5 halfhat ~@5 ride ~@5 ride ~@5 ride ~@5 [crash2,halfhat] ~@4 crash]
  >`,
  A: `<
    [ride ~@5 ride ~@5 ride ~@5 halfhat ~@5 ride ~@5 ride ~@5 ride ~@5 halfhat ~@4 ride]
    [~@6 ride ~@5 ride ~@5 halfhat ~@5 ride ~@5 ride ~@5 ride ~@5 halfhat ~@4 ride]!2
    [~@6 ride ~@5 ride ~@5 halfhat ~@5 ride ~@5 ride ~@5 ride ~@5 [halfhat,crash2] ~@4 [ride,crash]]
  >`,
  B: `<
    [~ ride ride halfhat ride ride ride halfhat]
    [ride ~@5 ride ~@5 ride ~@5 halfhat ~@5 ride ~@5 ride ~@5 ride ~@5 halfhat ~@4 ride]
    [~ ride ride halfhat ride ride ride halfhat]
    [ride ~@5 ride ~@5 ride ~@5 halfhat ~@5 ride ~@5 ride ~@5 ride ~@5 [halfhat,crash2] ~@4 crash]
  >`,
  H: `<
    [ride ride ride halfhat ride ride ride halfhat]!3
    [ride ~@5 ride ~@5 ride ~@5 halfhat ~@5 ride ~@5 ride ~@5 ride ~@5 [crash2,halfhat] ~@4 [hat,crash]]
  >`,
  V: `<
    [~ hat hat halfhat hat hat hat halfhat]
    [hat hat hat halfhat hat hat hat halfhat]
    [hat ~@5 hat ~@5 hat ~@5 halfhat ~@5 hat ~@5 hat ~@5 hat ~@5 halfhat ~@4 hat]
    [~@6 hat ~@5 hat ~@5 halfhat ~@5 hat ~@5 hat ~@5 hat ~@5 [halfhat,crash2] ~@4 crash]
  >`,
  T: `<
    [~ ride ride halfhat ride ride ride halfhat]
    [ride ~@5 ride ~@5 ride ~@5 halfhat ~@5 ride ~@5 ride ~@5 ride ~@5 halfhat ~@4 ride]
    [~@6 ride ~@5 ride ~@5 halfhat ~@5 ride ~@5 ride ~@5 ride ~@5 halfhat ~@4 ride]
    [~ ride ride halfhat ride ride ride halfhat]
  >`,
  C: `<
    [[crash,ride] ~@5 ride ~@5 ride ~@5 halfhat ~@5 ride ~@5 ride ~@5 ride ~@5 halfhat ~@4 ride]
    [~ ride ride halfhat ride ride ride halfhat]
    [ride ride ride halfhat ride ride ride halfhat]
    [ride ride ride halfhat ~ ~ ~ ~]
  >`,
  E: `<
    [crash ~ ride halfhat ~ ~ ride ride]
    [~ ~ ride halfhat ~ ~ ride ride]
    [~ ~ ~ halfhat ~ ~ ride ~]!2
  >`,
  W: `<
    [[ride,crash] ~@11 ride ~@11 halfhat ~@11 ride ~@10 ride]
    [~@12 ride ~@11 halfhat ~@11 ride ~@10 ride]
    [~ ride ride ride halfhat ride ride ride]
    [ride ride ride ride halfhat ride ~ ~]
  >`,
  D: `<
    [[china,ride] ride halfhat ride]
    [ride ride halfhat ride]!2
    [ride ~@11 ride ~@11 halfhat ~@11 ride ~@10 china]
  >`,
  D2: "<[ride ride halfhat ride]!3 [ride ~@11 ride ~@34 [china,crash]]>",
  Z: `<
    [~@6 ride ~@5 ride ~@5 halfhat ~@5 ride ~@5 ride ~@5 ride ~@5 halfhat ~@4 ride]
    [~ ride ride halfhat ride ride ride halfhat]
    [ride ~@5 ride ~@5 ride ~@5 halfhat ~@5 ride ~@5 ride ~@5 ride ~@5 halfhat ~@4 ride]
    [~@6 ride ~@5 ride ~@5 halfhat ~@5 [ride,china] ~@5 ride ~@5 ride ~@5 [crash2,halfhat] ~@4 ride]
  >`,
  B2: `<
    [crash ride ride halfhat ride ride ride halfhat]
    [ride ~@5 ride ~@5 ride ~@5 halfhat ~@5 ride ~@5 ride ~@5 ride ~@5 halfhat ~@4 ride]
    [~@6 ride ~@5 ride ~@5 halfhat ~@5 ride ~@5 ride ~@5 ride ~@5 halfhat ~@4 ride]
    [~@6 ride ~@5 ride ~@5 halfhat ~@5 ride ~@5 ride ~@5 ride ~@5 [halfhat,crash2] ~@4 [crash,ride]]
  >`,
  C2: `<
    [~ ride ride halfhat ride ride ride halfhat]
    [ride ~@5 ride ~@5 ride ~@5 halfhat ~@5 ride ~@5 ride ~@5 ride ~@5 halfhat ~@4 ride]
    [~ ride ride halfhat ride ride ride halfhat]
    [ride ~@5 ride ~@5 ride ~@5 halfhat ~@5 ride ~@5 ride ~@5 ride ~@5 [crash2,halfhat] ~@4 [ride,crash]]
  >`,
  X: `<
    [~@6 ride ~@5 ride ~@5 halfhat ~@5 ride ~@5 ride ~@5 ride ~@5 halfhat ~@4 ride]!3
    [[crash,hat] ride ride halfhat ride ride ride [halfhat,crash2]]
  >`,
})).gain(level({menu: 0, drive: 0.076, final: 0.086}, {D2: 1.15, E: 1.35, W: 1.1})).fmap(byDrum({china: 1.82, crash: 1.4, crash2: 0.97, halfhat: 0.65, hat: 0.99, ride: 1, ridebell: 1.58})).velocity("[1.1 1 0.7 1 1.1 1 1 1]*2").pan(0.32).postgain(1)

blast: s(part({
  I: `<
    [~@12 halfhat ~@11 halfhat ~@11 halfhat ~@10 crash2]!2
    [~@3 powerkick ~@2 powerkick ~@2 powerkick ~@2 [halfhat,powerkick] ~@2 powerkick ~@5 powerkick ~@2 halfhat ~@2 powerkick ~@2 powerkick ~@2 powerkick ~@2 [halfhat,powerkick] ~@5 powerkick ~@2 powerkick ~ crash2]
    [~ powerkick powerkick powerkick halfhat powerkick powerkick ~ halfhat powerkick powerkick ~ [halfhat,powerkick] ~@2 powerkick]
  >`,
  G: "<~!3 [~@47 crash2]>",
  A: `<
    [~@4 halfhat powerkick ~ powerkick halfhat ~@3 halfhat ~ powerkick powerkick]
    [crash2 ~@2 powerkick ~@2 powerkick ~@2 powerkick ~@2 halfhat ~@5 powerkick ~@2 powerkick ~@2 [halfhat,powerkick] ~@5 powerkick ~@2 powerkick ~@2 halfhat ~@2 powerkick ~@5 powerkick ~ crash2]
    [~@6 powersnare ~@5 [powerkick,halfhat] ~@2 powerkick ~@2 powersnare ~@2 powerkick ~@2 halfhat ~@5 powersnare ~@5 [powerkick,halfhat] ~@2 powerkick ~@2 powersnare ~@2 powerkick ~ crash2]
    [~@3 powerkick ~@2 powerkick ~@2 powerkick ~@2 halfhat ~@2 powerkick ~@2 powerkick ~@5 halfhat ~@2 powerkick ~@2 powerkick ~@5 [halfhat,powerkick] ~@8 powerkick ~ crash2]
  >`,
  B: `<
    [~ halfhat halfhat halfhat]
    [crash2 halfhat halfhat halfhat]
    [crash2 ~@11 halfhat ~@11 halfhat ~@11 halfhat ~@10 crash2]
    [~@12 halfhat ~@11 halfhat ~@11 halfhat ~@10 crash2]
  >`,
  H: `<
    [~@6 powersnare ~@5 halfhat ~@2 powerkick ~@2 powersnare ~@2 powerkick ~@2 halfhat ~@5 powersnare ~@5 halfhat ~@5 [powersnare,powerkick] ~@2 powerkick ~ crash2]
    [~@3 powerkick ~@2 [powersnare,powerkick] ~@2 powerkick ~@2 halfhat ~@5 [powersnare,powerkick] ~@2 powerkick ~@2 [halfhat,powerkick] ~@5 [powerkick,powersnare] ~@2 powerkick ~@2 halfhat ~@2 powerkick ~@2 powersnare ~@2 powerkick ~ crash2]
    [~@6 powersnare ~@5 [halfhat,powerkick] ~@2 powerkick ~@2 powersnare ~@2 powerkick ~@2 halfhat ~@5 powersnare ~@5 [halfhat,powerkick] ~@2 powerkick ~@2 powersnare ~@2 powerkick ~ crash2]
    [~ powerkick [powersnare,powerkick] powerkick halfhat powerkick [powersnare,powerkick] ~ halfhat powerkick [powerkick,powersnare] ~ [halfhat,powerkick] ~ powersnare powerkick]
  >`,
  V: `<
    [crash2 ~@11 halfhat ~@2 powerkick ~@5 powerkick ~@2 halfhat ~@11 halfhat ~@5 powerkick ~@2 powerkick ~ crash2]
    [~@3 powerkick ~@2 powerkick ~@2 powerkick ~@2 halfhat ~@5 powerkick ~@2 powerkick ~@2 [halfhat,powerkick] ~@5 powerkick ~@2 powerkick ~@2 halfhat ~@2 powerkick ~@5 powerkick ~ crash2]
    [~@6 powersnare ~@5 [powerkick,halfhat] ~@2 powerkick ~@2 powersnare ~@2 powerkick ~@2 halfhat ~@5 powersnare ~@5 [powerkick,halfhat] ~@2 powerkick ~@2 powersnare ~@2 powerkick ~ crash2]
    [~ powerkick powerkick powerkick halfhat powerkick powerkick ~ halfhat powerkick powerkick ~ [powerkick,halfhat] ~@2 powerkick]
  >`,
  T: `<
    [~ ~ ~ ridebell tomlow ridebell ~ ~]
    [ridebell ridebell ridebell tomlow]
    [ridebell ridebell ridebell [ridebell,tomlow]]
    [ridebell ~@4 ridebell ~@3 ridebell ~@2 tomlow ~@11]
  >`,
  C: `<
    [~@4 [halfhat,powerkick] powerkick ~ powerkick halfhat ~@3 halfhat powerkick ~ powerkick]
    [crash2 ~@2 powerkick ~@2 powerkick ~@5 [powerkick,halfhat] ~@2 powerkick ~@8 halfhat ~@2 powerkick ~@2 powerkick ~@2 powerkick ~@2 halfhat ~@2 powerkick ~@5 powerkick ~ crash2]
    [~@6 powersnare ~@5 [powerkick,halfhat] ~@2 powerkick ~@2 powersnare ~@2 powerkick ~@2 halfhat ~@5 powersnare ~@5 [halfhat,powerkick] ~@2 powerkick ~@2 powersnare ~@2 powerkick ~ crash2]
    [~ powerkick ~@2 halfhat powerkick ~ powerkick halfhat ~@7]
  >`,
  W: `<
    [~@9 tommid ~@8 tomlow ~@5 tomlow ~@14 tomhi ~@2 tommid ~@4 tomlow]
    [~@3 tommid ~@2 tomlow ~@4 tomhi ~@2 tommid tomlow]
    [tomlow ~@8 tommid ~@8 tomlow ~@17 powersnare ~@2 tomhi ~@2 tommid ~@2 tomlow ~ tomlow]
    [~@3 tommid ~@2 tomlow ~@2 tomhi tommid tomlow ~@4]
  >`,
  D: "~ hat ~ hat tomlow hat ~ hat",
  D2: `<
    [~ hat ~ hat tomlow hat ~ hat]!3
    [~@2 hat ~@3 hat ~@2 powersnare ~ powersnare ~ powersnare ~@2]
  >`,
  Z: `<
    [~@6 powersnare ~@5 halfhat ~@2 powerkick ~@2 powersnare ~@2 powerkick ~@2 halfhat ~@5 powersnare ~@5 halfhat ~@5 [powersnare,powerkick] ~@2 powerkick ~ crash2]
    [~@3 powerkick ~@2 [powersnare,powerkick] ~@2 powerkick ~@2 halfhat ~@5 [powerkick,powersnare] ~@2 powerkick ~@2 [halfhat,powerkick] ~@2 powersnare ~@2 [powerkick,powersnare] ~@2 [powersnare,powerkick] ~@2 halfhat ~@2 [powerkick,powersnare] ~@2 powersnare ~@2 [powersnare,powerkick] ~ powerkick]
    [crash2 ~@2 powerkick ~@2 [powersnare,powerkick] ~@2 powerkick ~@2 [powerkick,halfhat] ~@2 powerkick ~@2 [powersnare,powerkick] ~@2 powerkick ~@2 halfhat ~@5 powersnare ~@5 [halfhat,powerkick] ~@2 powerkick ~@2 powersnare ~@2 powerkick ~ crash2]
    [~@3 powerkick ~@2 [powersnare,powerkick] ~@2 powerkick ~@2 halfhat ~@2 powerkick ~@2 [powerkick,powersnare] ~@5 halfhat ~@2 powerkick ~@2 [powerkick,powersnare] ~@5 [halfhat,powerkick] ~@5 powersnare ~@2 powerkick ~ crash2]
  >`,
  B2: "<[~ halfhat halfhat halfhat] [crash2 halfhat halfhat halfhat]!3>",
  C2: `<
    [crash2 ~@3 [halfhat,powerkick] powerkick ~ powerkick halfhat ~@3 halfhat powerkick ~ powerkick]
    [crash2 powerkick powerkick ~ [powerkick,halfhat] powerkick ~@2 halfhat powerkick powerkick powerkick halfhat powerkick ~ powerkick]
    [crash2 ~ powersnare ~ [powerkick,halfhat] powerkick powersnare powerkick halfhat ~ powersnare ~ [halfhat,powerkick] powerkick powersnare powerkick]
    [crash2 ~@2 powerkick ~@8 halfhat ~@2 powerkick ~@5 powerkick ~@2 halfhat ~@2 powerkick ~@2 powerkick ~@5 [halfhat,powerkick] ~@2 powerkick ~@7 crash2]
  >`,
  X: `<
    [~@12 [powerkick,halfhat] ~@2 powerkick ~@5 powerkick ~@2 halfhat ~@11 halfhat ~@2 powerkick ~@5 powerkick ~ crash2]
    [~@3 powerkick ~@2 powerkick ~@5 [powerkick,halfhat] ~@2 powerkick ~@8 halfhat ~@2 powerkick ~@2 powerkick ~@2 powerkick ~@2 halfhat ~@2 powerkick ~@5 powerkick ~ crash2]
    [~@2 powersnare ~ [powerkick,halfhat] powerkick powersnare powerkick halfhat ~ powersnare ~ [halfhat,powerkick] powerkick powersnare powerkick]
    [crash2 powerkick ~@2 halfhat powerkick ~ powerkick halfhat powerkick powerkick ~ [powerkick,halfhat] powerkick ~@2]
  >`,
})).gain(level({menu: 0, drive: 0, final: 0.928}, {W: 0.9})).fmap(byDrum({crash2: 0.15, halfhat: 0.16, hat: 0.12, powerkick: 1, powersnare: 0.83, ridebell: 0.3, tomhi: 0.37, tomlow: 0.45, tommid: 0.38})).pan(0.60).postgain(1)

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
})).gain(level({menu: 0.067, drive: 0.164, final: 0.211}, {Z: 1.5})).fmap(byDrum({subdrop: 1.95, swell132: 1})).pan(0.44).postgain(1)

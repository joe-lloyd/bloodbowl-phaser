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

const STEP = 15 / BPM
const steps = (hap) => hap.whole.end.sub(hap.whole.begin).valueOf() * 16
const mute = (longest, fade = .021) => (hap) => {
  const seconds = Math.min(steps(hap) - .08, longest) * STEP
  const release = Math.min(seconds * .34, fade)
  return hap.withValue((value) => ({...value, clip: (seconds - release) / (steps(hap) * STEP), release}))
}

all((x) => x.room(.12).roomsize(1.1))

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
})).s("leadgtr").clip(1).release(.03).delay(0.22).delaytime(DOTTED_EIGHTH).delayfeedback(.33).gain(level({menu: 0.032, drive: 0.063, final: 0.089}, {A: 0.75, B: 0.75, C: 0.75, D: 0.9, E: 0.9, G: 0.65, H: 0.75, I: 0.7, T: 0.75, V: 0.85, X: 0.75})).velocity("[1.15 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1]").postgain(1)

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
})).s("bassvi_palm").withHap(mute(1.67)).gain(level({menu: 0.408, drive: 0.797, final: 0.897}, {G: 0.2, T: 1.1})).velocity("[1.15 1 1 1]*4").layer((x) => x.n(irand(3)).pan(.05), (x) => x.n(irand(3).add(1).mod(3)).pan(.95).nudge(.003)).postgain(1)

ring: note(part({
  G: "<d1 a1 g1 f#1>",
  C: "<g1 [~ e1] b0 [~ f#1]>",
  E: "<g1 [d1@5 d1@3] e1*2 f#1*2>",
  W: "<[g1@3 g1@2 g1@3] ~!3>",
  X: 'C',
})).s("bassvi_ring").withHap(mute(7)).gain(level({menu: 0.269, drive: 0.794, final: 0.936}, {E: 0.65, G: 0.25, W: 1.15})).layer((x) => x.n(irand(3)).pan(.05), (x) => x.n(irand(3).add(1).mod(3)).pan(.95).nudge(.003)).postgain(1)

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
})).s("bassvi_palm").clip(1).release(.021).gain(level({menu: 0, drive: 0.031, final: 0.514}, {A: 1.3, C: 1.3, I: 1.3, V: 1.3, W: 0.7})).velocity("[0.9 1.2 0.9 1.2 0.9 1.2 0.9 1 0.9 0.9 0.9 1.2 0.9 1 0.9 1]").layer((x) => x.n(irand(3)).pan(.05), (x) => x.n(irand(3).add(1).mod(3)).pan(.95).nudge(.003)).postgain(1)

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
})).s("chug").clip(1).release(.024).gain(level({menu: 0.317, drive: 0.586, final: 0.853})).velocity("[1.25 1 1 0.65 1 1 1.25 1 1 1 1.25 0.65 1 0.65 1.25 1]").layer((x) => x.n(irand(3)).pan(.05), (x) => x.n(irand(3).add(1).mod(3)).pan(.95).nudge(.003)).postgain(1)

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
})).s("synthbass").clip(1).release(.025).lpf(1300).gain(level({menu: 0.142, drive: 0.195, final: 0.195}, {D: 1.35, E: 0.9, G: 0.3, T: 1.1, W: 1.35})).velocity("[1.15 1 1 1]*4").postgain(1)

drums: s(part({
  I: `<
    [powerkick ~ ~ powerkick [powersnare,powerkick] ~ ~ ~]!2
    [powerkick ~@5 powerkick ~ [powerkick,powersnare] ~@4 powerkick ~@2]
    [powerkick ~@3 powerkick ~@2 powerkick [powerkick,powersnare] ~@2 powerkick powersnare [tomhi,powerkick] [tommid,powerkick] tomlow]
  >`,
  G: "<~!3 [powerkick ~@7 [powerkick,powersnare] ~@3 powersnare tomhi tommid tomlow]>",
  A: `<
    [powerkick powerkick powerkick powerkick powerkick ~ powerkick ~ [powersnare,powerkick] powerkick powerkick powerkick powerkick powerkick ~@2]
    [powerkick ~@3 powerkick powerkick ~@2 powersnare powerkick ~@2 powerkick ~ powerkick ~]
    [powerkick powerkick powerkick powerkick ~@2 powerkick ~ [powerkick,powersnare] powerkick powerkick powerkick ~@2 powerkick ~]
    [powerkick ~@3 powerkick ~@2 powerkick [powerkick,powersnare] ~@2 powerkick powersnare [tomhi,powerkick] [tommid,powerkick] tomlow]
  >`,
  B: `<
    [powerkick powerkick powerkick powerkick [powerkick,powersnare] powerkick powerkick powerkick powerkick powerkick powerkick powerkick [powerkick,powersnare] powerkick powerkick powerkick]
    [powerkick [powerkick,powersnare] powerkick [powersnare,powerkick] powerkick [powersnare,powerkick] powerkick [powersnare,powerkick] powerkick [powersnare,powerkick] powerkick [powersnare,powerkick] powerkick [powerkick,powersnare] powerkick [powersnare,powerkick]]
    [powerkick powerkick powerkick powerkick [powerkick,powersnare] powerkick powerkick powerkick powerkick powerkick powerkick powerkick [powersnare,powerkick] powerkick powerkick powerkick]
    [powerkick [powersnare,powerkick] powerkick [powerkick,powersnare] powerkick [powerkick,powersnare] powerkick [powersnare,powerkick] powerkick [powersnare,powerkick] powerkick [powerkick,powersnare] [powerkick,powersnare] [powersnare,tomhi,powerkick] [tommid,powerkick] [powerkick,tomlow,powersnare]]
  >`,
  H: `<
    [powerkick powerkick powerkick powerkick powerkick ~ powerkick ~ [powersnare,powerkick] powerkick powerkick powerkick powerkick powerkick ~@2]
    [powerkick ~@3 powerkick powerkick ~@2 powersnare powerkick ~@2 powerkick ~ powerkick ~]
    [powerkick powerkick powerkick powerkick ~@2 powerkick ~ [powersnare,powerkick] powerkick powerkick powerkick ~@2 powerkick ~]
    [powerkick ~@3 powerkick ~@2 powerkick [powersnare,powerkick] ~@2 powerkick powersnare [powerkick,tomhi] [powerkick,tommid] tomlow]
  >`,
  V: `<
    [powerkick powerkick powerkick powerkick powerkick ~ powerkick ~ [powersnare,powerkick] powerkick powerkick powerkick powerkick powerkick ~@2]
    [powerkick ~@3 powerkick powerkick ~@2 powersnare powerkick ~@2 powerkick ~ powerkick ~]
    [powerkick powerkick powerkick powerkick ~@2 powerkick ~ [powerkick,powersnare] powerkick powerkick powerkick ~@2 powerkick ~]
    [powerkick ~@3 powerkick ~@2 powerkick [powersnare,powerkick] ~@2 powerkick powersnare [tomhi,powerkick] [tommid,powerkick] tomlow]
  >`,
  T: `<
    [powerkick powerkick powerkick powerkick powerkick ~ powerkick ~ [powerkick,powersnare] ~ powerkick powerkick powerkick ~ powerkick powerkick]
    [powerkick ~@2 [powerkick,powersnare] ~@2 powerkick ~@2 [powerkick,powersnare] ~@2 powerkick ~@2 [powerkick,powersnare] ~@2 powerkick ~@2 [powerkick,powersnare] ~@2 powerkick ~@5 powerkick snare ~@4 [powerkick,powersnare] ~@5 powerkick ~@5]
    [powerkick [powerkick,powersnare] powerkick [powerkick,powersnare] powerkick [powersnare,powerkick] powerkick [powerkick,powersnare] powerkick [powerkick,powersnare] powerkick [powerkick,powersnare] [powerkick,powersnare] ~ powerkick powerkick]
    [powerkick ~@9 powerkick ~ powerkick ~@5 powerkick ~@5 [powerkick,powersnare] ~@5 powerkick ~@2 powerkick ~@2 [powersnare,powerkick] ~@2 tomhi ~@2 [powerkick,tommid] ~@2 tomlow ~@2]
  >`,
  C: `<
    [powerkick powerkick powerkick powerkick ~@2 powerkick ~ [powerkick,powersnare] powerkick powerkick powerkick powerkick ~ powerkick ~]
    [powerkick ~@2 powerkick ~@2 powerkick powerkick [powerkick,powersnare] ~@3 powerkick ~ powerkick ~]
    [powerkick powerkick powerkick powerkick ~@2 powerkick ~ [powerkick,powersnare] powerkick powerkick powerkick ~@2 powerkick ~]
    [powerkick ~@5 powerkick ~@2 powerkick ~@2 powerkick ~@5 powerkick ~@5 [powerkick,powersnare] ~@8 powerkick ~@2 powersnare ~ snare tomhi ~@2 tommid ~ tommid tomlow ~@2]
  >`,
  E: `<
    [china ~ ~ powerkick [powersnare,tomlow] powerkick ~ ~]
    [powerkick ~ ~ powerkick [powersnare,tomlow] powerkick ~ ~]
    [powerkick ~ ~ powerkick powersnare powerkick ~ ~]
    [powerkick ~@5 powerkick ~ powersnare ~ powerkick ~ powersnare tomhi tommid tomlow]
  >`,
  W: `<
    [powerkick ~@2 tommid ~@2 [powerkick,tomlow] ~ [tomlow,snare,powersnare] ~ powerkick ~@2 tomhi tommid ~]
    [[powerkick,tomlow] ~@2 [powerkick,tommid] ~@2 [powerkick,tomlow] ~ [snare,powersnare] ~ powerkick tomhi ~ powerkick tommid tomlow]
    [[powerkick,tomlow] ~@2 [tommid,powerkick] ~@2 [powerkick,tomlow] ~ [snare,powersnare] ~ powerkick powerkick powersnare tomhi [powerkick,tommid] tomlow]
    [[tomlow,powerkick] ~@2 powerkick ~@2 powerkick ~@2 [tommid,powerkick] powerkick ~ powerkick ~@2 powerkick ~@2 [powerkick,tomlow] ~@2 powerkick ~@2 [snare,powersnare] ~@2 [tomhi,powerkick] ~@2 [powerkick,tommid] ~@2 [tomlow,powerkick] powerkick ~@13]
  >`,
  D: `<
    [powerkick ~@2 powerkick ~@2 powerkick ~ [snare,powersnare] ~ powerkick powerkick ~@2 powerkick ~]
    [powerkick ~@2 powerkick ~@2 [powerkick,snare] ~ [snare,powersnare] ~ powerkick ~@2 powerkick ~@2]
    [powerkick ~@8 powerkick powerkick ~@7 powerkick ~@5 [snare,powersnare] ~@5 powerkick ~@2 powerkick ~@8 powerkick ~@5]
    [powerkick ~@2 powerkick ~@2 powerkick ~ [snare,powersnare] ~ powerkick powerkick ~@2 powerkick snare]
  >`,
  D2: `<
    [powerkick ~@2 powerkick ~@2 powerkick ~ [snare,powersnare] ~ powerkick powerkick ~@2 powerkick ~]
    [powerkick ~@2 powerkick ~@2 [powerkick,snare] ~ [snare,powersnare] ~ powerkick ~@2 powerkick ~@2]
    [powerkick ~@2 powerkick ~@2 powerkick ~ [snare,powersnare] ~ powerkick powerkick ~@2 powerkick ~]
    [powerkick ~@2 powerkick ~@2 powerkick ~ powerkick powerkick powerkick powerkick powerkick powerkick [tomlow,powersnare] ~]
  >`,
  Z: `<
    [tomlow powerkick powerkick powerkick powerkick ~ powerkick ~ [powerkick,powersnare] powerkick powerkick powerkick powerkick powerkick ~@2]
    [powerkick ~@3 powerkick powerkick ~@2 [powerkick,powersnare] powerkick powerkick powerkick powerkick powerkick powerkick powerkick]
    [powerkick [powerkick,powersnare] powerkick [powerkick,powersnare] ~ powersnare powerkick powersnare [powersnare,powerkick] powerkick powerkick powerkick ~@2 powerkick ~]
    [powerkick ~@3 powerkick ~@2 powerkick [powersnare,powerkick] ~@2 powerkick powersnare [tomhi,powerkick] [powerkick,tommid] tomlow]
  >`,
  B2: `<
    [powerkick powerkick powerkick powerkick [powerkick,powersnare] powerkick powerkick powerkick powerkick powerkick powerkick powerkick [powersnare,powerkick] powerkick powerkick powerkick]
    [powerkick [powerkick,powersnare] powerkick [powerkick,powersnare] powerkick [powerkick,powersnare] powerkick [powerkick,powersnare] powerkick [powersnare,powerkick] powerkick [powersnare,powerkick] powerkick [powerkick,powersnare] powerkick [powerkick,powersnare]]
    [powerkick powerkick powerkick powerkick [powersnare,powerkick] powerkick powerkick powerkick powerkick powerkick powerkick powerkick [powerkick,powersnare] powerkick powerkick powerkick]
    [powerkick [powersnare,powerkick] powerkick [powersnare,powerkick] powerkick [powersnare,powerkick] powerkick [powerkick,powersnare] powerkick [powersnare,powerkick] powerkick [powersnare,powerkick] [powerkick,powersnare] [powerkick,tomhi,powersnare] [tommid,powerkick] [powerkick,tomlow,powersnare]]
  >`,
  C2: `<
    [powerkick powerkick powerkick powerkick ~@2 powerkick ~ [powerkick,powersnare] powerkick powerkick powerkick powerkick ~ powerkick ~]
    [powerkick ~@2 powerkick ~@2 powerkick powerkick [powerkick,powersnare] ~@3 powerkick ~ powerkick ~]
    [powerkick powerkick powerkick powerkick ~@2 powerkick ~ [powerkick,powersnare] powerkick powerkick powerkick ~@2 powerkick ~]
    [powerkick ~ powerkick powerkick powerkick ~ powerkick ~ [powersnare,powerkick] ~@2 powerkick powersnare tomhi [powerkick,tommid] [tomlow,powerkick]]
  >`,
  X: `<
    [powerkick powerkick powerkick powerkick ~@2 powerkick ~ [powerkick,powersnare] powerkick powerkick powerkick powerkick ~ powerkick ~]
    [powerkick ~@2 powerkick ~@2 powerkick powerkick [powerkick,powersnare] ~@3 powerkick ~ powerkick ~]
    [powerkick powerkick powerkick powerkick ~@2 powerkick ~ [powerkick,powersnare] powerkick powerkick powerkick ~@2 powerkick ~]
    [powerkick ~ powerkick powerkick powerkick ~ powerkick ~ [powerkick,powersnare] ~@2 powerkick powersnare tomhi [powerkick,tommid] [tomlow,powerkick]]
  >`,
})).gain(level({menu: 0.15, drive: 0.714, final: 0.785}, {E: 0.9, G: 1.15, I: 1.2})).fmap(byDrum({china: 0.28, powerkick: 1, powersnare: 0.92, snare: 0.38, tomhi: 0.63, tomlow: 0.8, tommid: 0.75})).velocity("[1.2 0.9 1 1 1.2 0.9 1 0.9 1.2 1 1 0.9 1.2 1 1 1]").postgain(1)

cymbals: s(part({
  I: `<
    [[crash,hat] hat hat halfhat hat hat hat halfhat]
    [hat hat hat halfhat hat hat hat halfhat]!2
    [hat hat hat halfhat hat hat hat [crash2,halfhat]]
  >`,
  G: "<ridebell!3 [ride ride ride halfhat ride ride ride [crash2,halfhat]]>",
  A: `<
    [[crash,ride] ride ride halfhat ride ride ride halfhat]
    [ride ride ride halfhat ride ride ride halfhat]!2
    [ride ride ride halfhat ride ride ride [halfhat,crash2]]
  >`,
  B: `<
    [[ride,crash] ride ride halfhat ride ride ride halfhat]
    [ride ride ride halfhat ride ride ride halfhat]!2
    [ride ride ride halfhat ride ride ride [halfhat,crash2]]
  >`,
  H: `<
    [[crash,ride] ride ride halfhat ride ride ride halfhat]
    [ride ride ride halfhat ride ride ride halfhat]!2
    [ride ride ride halfhat ride ride ride [crash2,halfhat]]
  >`,
  V: `<
    [[hat,crash] hat hat halfhat hat hat hat halfhat]
    [hat hat hat halfhat hat hat hat halfhat]!2
    [hat hat hat halfhat hat hat hat [halfhat,crash2]]
  >`,
  T: `<
    [crash ride ride halfhat ride ride ride halfhat]
    [ride ride ride halfhat ride ride ride halfhat]!3
  >`,
  C: `<
    [[crash,ride] ride ride halfhat ride ride ride halfhat]
    [ride ride ride halfhat ride ride ride halfhat]!2
    [ride ride ride halfhat ~ ~ ~ ~]
  >`,
  E: `<
    [crash ~ ride halfhat ~ ~ ride ride]
    [~ ~ ride halfhat ~ ~ ride ride]
    [~ ~ ~ halfhat ~ ~ ride ~]!2
  >`,
  W: `<
    [[ride,crash] ride halfhat ride]
    [ride ride halfhat ride]
    [ride ride ride ride halfhat ride ride ride]
    [ride ride ride ride halfhat ride ~ ~]
  >`,
  D: "<[[china,ride] ride halfhat ride] [ride ride halfhat ride]!3>",
  D2: "<[[china,ride] ride halfhat ride] [ride ride halfhat ride]!2 [ride ride ~ ~]>",
  Z: `<
    [[china,crash] ride ride halfhat ride ride ride halfhat]
    [ride ride ride halfhat ride ride ride halfhat]!2
    [ride ride ride halfhat [ride,china] ride ride [crash2,halfhat]]
  >`,
  C2: 'H',
  X: 'B',
})).gain(level({menu: 0, drive: 0.076, final: 0.086}, {E: 1.35, W: 1.1})).fmap(byDrum({china: 1.82, crash: 1.4, crash2: 0.97, halfhat: 0.65, hat: 0.99, ride: 1, ridebell: 1.58})).velocity("[1.1 1 0.7 1 1.1 1 1 1]*2").pan(0.32).postgain(1)

blast: s(part({
  I: `<
    [crash2 halfhat halfhat halfhat]!2
    [crash2 powerkick powerkick powerkick [halfhat,powerkick] powerkick ~ powerkick halfhat powerkick powerkick powerkick [halfhat,powerkick] ~ powerkick powerkick]
    [crash2 powerkick powerkick powerkick halfhat powerkick powerkick ~ halfhat powerkick powerkick ~ [halfhat,powerkick] ~@2 powerkick]
  >`,
  A: `<
    [crash2 ~@3 halfhat powerkick ~ powerkick halfhat ~@3 halfhat ~ powerkick powerkick]
    [crash2 powerkick powerkick powerkick halfhat ~ powerkick powerkick [halfhat,powerkick] ~ powerkick powerkick halfhat powerkick ~ powerkick]
    [crash2 ~ powersnare ~ [powerkick,halfhat] powerkick powersnare powerkick halfhat ~ powersnare ~ [powerkick,halfhat] powerkick powersnare powerkick]
    [crash2 powerkick powerkick powerkick halfhat powerkick powerkick ~ halfhat powerkick powerkick ~ [halfhat,powerkick] ~@2 powerkick]
  >`,
  B: "crash2 halfhat halfhat halfhat",
  H: `<
    [crash2 ~ powersnare ~ halfhat powerkick powersnare powerkick halfhat ~ powersnare ~ halfhat ~ [powersnare,powerkick] powerkick]
    [crash2 powerkick [powersnare,powerkick] powerkick halfhat ~ [powersnare,powerkick] powerkick [halfhat,powerkick] ~ [powerkick,powersnare] powerkick halfhat powerkick powersnare powerkick]
    [crash2 ~ powersnare ~ [halfhat,powerkick] powerkick powersnare powerkick halfhat ~ powersnare ~ [halfhat,powerkick] powerkick powersnare powerkick]
    [crash2 powerkick [powersnare,powerkick] powerkick halfhat powerkick [powersnare,powerkick] ~ halfhat powerkick [powerkick,powersnare] ~ [halfhat,powerkick] ~ powersnare powerkick]
  >`,
  V: `<
    [crash2 ~@3 halfhat powerkick ~ powerkick halfhat ~@3 halfhat ~ powerkick powerkick]
    [crash2 powerkick powerkick powerkick halfhat ~ powerkick powerkick [halfhat,powerkick] ~ powerkick powerkick halfhat powerkick ~ powerkick]
    [crash2 ~ powersnare ~ [powerkick,halfhat] powerkick powersnare powerkick halfhat ~ powersnare ~ [powerkick,halfhat] powerkick powersnare powerkick]
    [crash2 powerkick powerkick powerkick halfhat powerkick powerkick ~ halfhat powerkick powerkick ~ [powerkick,halfhat] ~@2 powerkick]
  >`,
  T: `<
    [~ ~ ~ ridebell tomlow ridebell ~ ~]
    [ridebell ridebell ridebell tomlow]
    [ridebell ridebell ridebell [ridebell,tomlow]]
    [ridebell ~@4 ridebell ~@3 ridebell ~@2 tomlow ~@11]
  >`,
  C: `<
    [~@4 [halfhat,powerkick] powerkick ~ powerkick halfhat ~@3 halfhat powerkick ~ powerkick]
    [crash2 powerkick powerkick ~ [powerkick,halfhat] powerkick ~@2 halfhat powerkick powerkick powerkick halfhat powerkick ~ powerkick]
    [crash2 ~ powersnare ~ [powerkick,halfhat] powerkick powersnare powerkick halfhat ~ powersnare ~ [halfhat,powerkick] powerkick powersnare powerkick]
    [crash2 powerkick ~@2 halfhat powerkick ~ powerkick halfhat ~@7]
  >`,
  W: `<
    [~@3 tommid ~@2 tomlow ~ tomlow ~@4 tomhi tommid ~]
    [tomlow ~@2 tommid ~@2 tomlow ~@4 tomhi ~@2 tommid tomlow]
    [tomlow ~@2 tommid ~@2 tomlow ~@5 powersnare tomhi tommid tomlow]
    [tomlow ~@2 tommid ~@2 tomlow ~@2 tomhi tommid tomlow ~@4]
  >`,
  D: "~ hat ~ hat tomlow hat ~ hat",
  D2: `<
    [~ hat ~ hat tomlow hat ~ hat]!3
    [~@2 hat ~@3 hat ~@2 powersnare ~ powersnare ~ powersnare ~@2]
  >`,
  Z: `<
    [~@2 powersnare ~ halfhat powerkick powersnare powerkick halfhat ~ powersnare ~ halfhat ~ [powersnare,powerkick] powerkick]
    [crash2 powerkick [powersnare,powerkick] powerkick halfhat ~ [powerkick,powersnare] powerkick [halfhat,powerkick] powersnare [powerkick,powersnare] [powersnare,powerkick] halfhat [powerkick,powersnare] powersnare [powersnare,powerkick]]
    [[powerkick,crash2] powerkick [powersnare,powerkick] powerkick [powerkick,halfhat] powerkick [powersnare,powerkick] powerkick halfhat ~ powersnare ~ [halfhat,powerkick] powerkick powersnare powerkick]
    [crash2 powerkick [powersnare,powerkick] powerkick halfhat powerkick [powerkick,powersnare] ~ halfhat powerkick [powerkick,powersnare] ~ [halfhat,powerkick] ~ powersnare powerkick]
  >`,
  C2: `<
    [crash2 ~@3 [halfhat,powerkick] powerkick ~ powerkick halfhat ~@3 halfhat powerkick ~ powerkick]
    [crash2 powerkick powerkick ~ [powerkick,halfhat] powerkick ~@2 halfhat powerkick powerkick powerkick halfhat powerkick ~ powerkick]
    [crash2 ~ powersnare ~ [powerkick,halfhat] powerkick powersnare powerkick halfhat ~ powersnare ~ [halfhat,powerkick] powerkick powersnare powerkick]
    [crash2 powerkick ~@2 halfhat powerkick ~ powerkick halfhat powerkick powerkick ~ [halfhat,powerkick] powerkick ~@2]
  >`,
  X: `<
    [crash2 ~@3 [powerkick,halfhat] powerkick ~ powerkick halfhat ~@3 halfhat powerkick ~ powerkick]
    [crash2 powerkick powerkick ~ [powerkick,halfhat] powerkick ~@2 halfhat powerkick powerkick powerkick halfhat powerkick ~ powerkick]
    [crash2 ~ powersnare ~ [powerkick,halfhat] powerkick powersnare powerkick halfhat ~ powersnare ~ [halfhat,powerkick] powerkick powersnare powerkick]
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

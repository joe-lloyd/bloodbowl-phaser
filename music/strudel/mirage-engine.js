setcpm(156 / 4)
samples('./audio/strudel.json')
const PACK = 'project://folder/overtime/'
const overtime = await fetch(PACK + 'overtime.mjs').then((res) => res.text()).then((code) => import(URL.createObjectURL(new Blob([code], {type: 'text/javascript'}))))
await overtime.register(globalThis, PACK)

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
const level = (layers, sections = {}) => arrange(...FORM.map((name) => [4, pure(layers[layerOf(name)] * (lookup(sections, name) ?? 1))]))
const byDrum = (levels) => (value) => ({...value, gain: value.gain * (levels[value.s] ?? 1)})

const steps = (hap) => hap.whole.end.sub(hap.whole.begin).valueOf() * 16
const mute = (longest) => (hap) => hap.withValue((value) => ({...value, clip: Math.min(steps(hap) - .08, longest) / steps(hap)}))

all((x) => x.room(.12).roomsize(1.1))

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
})).s("ot_chip").n(2).delay(.15).delaytime(DOTTED_EIGHTH).delayfeedback(.55).gain(level({menu: 0.075, drive: 0.073, final: 0.081}, {G: 0.4, H: 0.45, S: 0.4, V: 0.55, W: 0.5})).pan(0.43).postgain(1)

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
})).s("ot_chip").n(2).delay(.15).delaytime(DOTTED_EIGHTH).delayfeedback(.55).gain(level({menu: 0.024, drive: 0.023, final: 0.026}, {H: 0.45, V: 0.55})).pan(0.74).postgain(1)

chipLow: note(part({
  L: "<[f4 f#4 d4 ~] [f#4 d4 c#4 g#3] [a3 d4 a3 g#3] [f3 d3 g#3 f3]>",
  R: 'L',
  C: 'L',
  F: 'L',
  X: 'L',
})).s("ot_chip").n(2).delay(.15).delaytime(DOTTED_EIGHTH).delayfeedback(.55).gain(level({menu: 0.035, drive: 0.034, final: 0.037})).pan(0.66).postgain(1)

chipArp: note(part({
  F: `<
    [~ c#4 ~ g#4 ~ c#5 ~ g#4 ~ c#4 ~ c#5 ~ g#4 ~ c#4]
    [~ c#5 ~ f#5 ~ c#5 ~ f#4 ~ f#5 ~ c#5 ~ f#4 ~ f#4]
    [~ d5 ~ a4 ~ d4 ~ d5 ~ a4 ~ d4 ~ d4 ~ a4]
    [~ g#4 ~ c#4 ~ c#5 ~ g#4 ~ c#4 ~ c#4 ~ g#4 ~ c#5]
  >`,
})).s("ot_chip").n(2).delay(.15).delaytime(DOTTED_EIGHTH).delayfeedback(.55).gain(level({menu: 0.018, drive: 0.017, final: 0.02})).postgain(1)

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
})).s("ot_prism").delay(.25).delaytime(DOTTED_EIGHTH).delayfeedback(.33).glide(part({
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
})).gain(level({menu: 0.06, drive: 0.117, final: 0.14}, {A: 0.8, H: 0.9, L: 0.1, R: 0.45})).postgain(1)

scream: note(part({
  L: "<[f7 ~ ~ f7 ~ c#7 ~ ~] [~ ~ ~ ~ ~ a6 g#6 ~] [a6 ~ ~ c#7 ~ ~ g#6 ~] [~ ~ ~ f6 ~ f#6 f6 ~]>",
  R: 'L',
  C: 'L',
  F: "<[f7 ~ ~ f7 ~ c#7 ~ ~] [~ ~ ~ ~ ~ a6 ~ ~] [~ ~ ~ c#7 ~ ~ ~ ~] [f6 ~ ~ f6 ~ f#6 ~ ~]>",
})).s("ot_prism").glide(-7).accent(1).delay(.15).delaytime(DOTTED_EIGHTH).delayfeedback(.55).gain(level({menu: 0, drive: 0, final: 0.097}, {L: 0.1, R: 0.45})).pan(0.71).postgain(1)

sitar: note(part({
  I: "<~ [~ ~ ~ f#4@2 ~ ~ f4, ~ f4, ~ ~ ~ ~ ~ d4@3] ~ [~ ~ ~ f4@2 ~ c#4@2, ~ d4]>",
  G: `<
    [c#5*2, ~ ~ ~ d5@2 ~ g#4@2]
    [a4@3 f#4@4 ~, ~ g#4 ~ d4]
    [f4 g#4, ~ ~ ~ f#4@2 ~ c#5@2]
    [b4@3 g#4@2 ~ f4@2, ~ ~ a4@2 f#4@3 d4]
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
    [g#4 d5, ~ ~ c#5@3 c#5@3]
    [d5 g#4, ~ ~ ~ a4@2 f#4@3]
    [g#4@3 f4@3 f4@2, ~ ~ f#4@2 ~ d4@2 ~]
    [f#4@3 d4@2 ~ ~ ~, ~ f4 c#4@2]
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
  X: 'F',
})).s("ot_guest2").delay(.15).delaytime(DOTTED_EIGHTH).delayfeedback(.55).gain(level({menu: 0.056, drive: 0.058, final: 0.062}, {G: 1.55, H: 0.7, S: 1.55, V: 1.25, W: 1.4})).pan(0.45).postgain(1)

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
})).s("ot_clean").n(irand(3)).delay(.25).delaytime(DOTTED_EIGHTH).delayfeedback(.33).gain(level({menu: 0.031, drive: 0.029, final: 0.028}, {G: 1.9, I: 2.75, S: 1.9})).velocity("[1.25 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1]").postgain(1)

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
})).s("ot_pad").gain(level({menu: 0.007, drive: 0.007, final: 0.006})).pan(0.61).postgain(1)

rhodes: note(part({
  R: `<
    [f4@2 ~ f4 ~ c#4@2 ~, ~ ~ f#4 ~ d4 ~ ~ d4]
    [f#4 ~ d4@2 ~ a3 ~ f#3, ~ f4 ~ ~ c#4 ~ g#3 ~]
    [a3 ~ d4 ~ a3@2 ~ f#3, ~ b3 ~ c#4 ~ ~ g#3 ~]
    [f3@2 ~ f3 ~ f#3 ~ d3, ~ d3 g#3 f3]
  >`,
  C: 'R',
  H2: 'R',
})).s("ot_rhodes").delay(.25).delaytime(DOTTED_EIGHTH).delayfeedback(.33).gain(level({menu: 0.041, drive: 0.039, final: 0.037}, {C: 0.8, H2: 0.7})).pan(0.69).postgain(1)

flute: note(part({
  C: `<
    [f5@2 ~ f5 ~ c#5@2 ~, ~ ~ f#5 ~ d5 ~ ~ d5]
    [f#5 ~ d5@2 ~ a4 ~ f#4, ~ f5 ~ ~ c#5 ~ g#4 ~]
    [a4 ~ d5 ~ a4@2 ~ f#4, ~ b4 ~ c#5 ~ ~ g#4 ~]
    [f4@2 ~ f4 ~ f#4 ~ d4, ~ d4 g#4 f4]
  >`,
  H2: 'C',
})).s("ot_flute").delay(.25).delaytime(DOTTED_EIGHTH).delayfeedback(.33).gain(level({menu: 0.029, drive: 0.028, final: 0.026}, {H2: 0.9})).pan(0.32).postgain(1)

pizzicato: note(part({
  C: `<
    [f4@2 ~ f4 ~ c#4@2 ~, ~ ~ f#4 ~ d4 ~ ~ d4]
    [f#4 ~ d4@2 ~ a3 ~ f#3, ~ f4 ~ ~ c#4 ~ g#3 ~]
    [a3 ~ d4 ~ a3@2 ~ f#3, ~ b3 ~ c#4 ~ ~ g#3 ~]
    [f3@2 ~ f3 ~ f#3 ~ d3, ~ d3 g#3 f3]
  >`,
})).s("ot_pizzicato").delay(.25).delaytime(DOTTED_EIGHTH).delayfeedback(.33).gain(level({menu: 0.025, drive: 0.024, final: 0.023})).pan(0.69).postgain(1)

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
})).gain(level({menu: 0.017, drive: 0.024, final: 0.029}, {W: 0.85})).velocity("[1 1 1 1 1 1 1.1 1 0.9 1 0.9 1 1 1 1 1]").postgain(1)

slap: note(part({
  G: "<[~ ~ ~ g#1 ~ ~ ~ ~] [d1@2 ~ ~ ~ ~ ~ d1] [~ ~ ~ g#1 ~ ~ ~ ~] [~ ~ ~ b1 ~ ~ ~ ~]>",
  V: 'G',
  S: 'G',
  W: "<[c#1@3 ~@6 g#1@2 ~@5] [d1@3 ~@6 a1@2 ~@5] [c#1@3 ~@6 g#1@2 ~@5]!2>",
})).s("ot_slap_fret").gain(level({menu: 0.013, drive: 0.018, final: 0.022}, {G: 1.15, S: 1.15, V: 1.15})).postgain(1)

pop: note(part({
  G: "<~ [~ d2 ~ ~] [~ c#2] [~ f#2]>",
  V: 'G',
  S: 'G',
  W: "<[~@4 c#2 ~@6 c#2@2 ~@3] [~@4 d2 ~@6 d2@2 ~@3] [~@4 c#2 ~@6 c#2@2 ~@3]!2>",
})).s("ot_pop_fret").gain(level({menu: 0.009, drive: 0.013, final: 0.015}, {G: 1.15, S: 1.15, V: 1.15})).postgain(1)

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
})).s("ot_palm").withHap(mute(1.67)).gain(level({menu: 0.18, drive: 0.362, final: 0.409}, {L: 0.65, S: 0.55, V: 0.75})).velocity("[1.15 1 1 1]*4").layer((x) => x.n(irand(3)).pan(.05), (x) => x.n(irand(3).add(1).mod(3)).pan(.95).nudge(.003)).postgain(1)

ring: note(part({
  G: "<[[f#1,c#1]] d1 c#1 b1>",
  L: "<c#1 [~ f#1] d1 [~ c#1]>",
  R: "<[[f#1,c#1]] [~ f#1] d1 [~ c#1]>",
  C: 'R',
  S: "<[[c#1,f#1]] d1 c#1 b1>",
  F: 'L',
  X: 'L',
})).s("ot_ring").withHap(mute(7)).gain(level({menu: 0.083, drive: 0.277, final: 0.329}, {G: 0.3, L: 0.65, S: 0.3})).layer((x) => x.n(irand(3)).pan(.05), (x) => x.n(irand(3).add(1).mod(3)).pan(.95).nudge(.003)).postgain(1)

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
})).s("ot_palm").gain(level({menu: 0, drive: 0.022, final: 0.368}, {F: 0.75, H: 0.5, L: 0.65, V: 0.75, X: 0.75})).layer((x) => x.n(irand(3)).pan(.05), (x) => x.n(irand(3).add(1).mod(3)).pan(.95).nudge(.003)).postgain(1)

chug: note(part({
  S: "<c#1 ~!3>",
  W: `<
    [c#1 ~ ~ c#1 ~ c#1 ~ ~]
    [d1@2 ~ d1@2 ~ d1@2 ~@2 d1@2 d1@2 d1@2]
    [c#1 ~@2 c#1 c#1 ~ c#1 ~@2 c#1 c#1 ~ c#1 ~ c#1 ~]
    [c#1 c#1 ~ c#1 c#1 ~ c#1 c#1 ~ c#1 c#1 c#1 ~@4]
  >`,
})).s("ot_dead").gain(level({menu: 0.287, drive: 0.53, final: 0.798}, {S: 0.5})).layer((x) => x.n(irand(6)).pan(.05), (x) => x.n(irand(6).add(2).mod(6)).pan(.95).nudge(.003)).postgain(1)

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
})).s("ot_bass").lpf(1300).gain(level({menu: 0.106, drive: 0.146, final: 0.147}, {W: 1.35})).velocity("[1.15 1 1 1 1 1 1 1 1.15 1 1 1 1.15 1 1 1]").postgain(1)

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
})).gain(level({menu: 0.034, drive: 0.138, final: 0.151}, {G: 0.8, S: 0.8, W2: 0.9, W3: 0.85})).fmap(byDrum({ot_halfhat: 0.16, ot_hat: 0.19, ot_kick: 1, ot_rimsnare: 0.34, ot_snare: 1.18, ot_tomhi: 0.65, ot_tomlow: 0.9, ot_tommid: 0.8})).velocity("[1.25 1 1 1 1 0.9 1 0.8 1.25 1 1 1 1 1 1 1]").postgain(1)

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
})).gain(level({menu: 0, drive: 0.016, final: 0.018}, {G: 0.85, I: 1.1, S: 0.85})).fmap(byDrum({ot_bell: 1.51, ot_china: 1.84, ot_crash: 1.37, ot_crash2: 0.98, ot_halfhat: 0.64, ot_hat: 0.81, ot_ride: 1})).velocity("[1.1 1 0.7 1 1.1 1 1 1]*2").pan(0.33).postgain(1)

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
})).gain(level({menu: 0, drive: 0, final: 0.165}, {C: 0.4, F: 0.45, G: 0.8, R: 0.45, S: 0.85})).fmap(byDrum({ot_bell: 0.19, ot_crash2: 0.16, ot_halfhat: 0.16, ot_kick: 1, ot_snare: 0.87, ot_tomlow: 0.54, ot_tommid: 0.53})).velocity("[1 1 1 0.75 1 1 1 1 1 1 1 1 1 1 1 1]").pan(0.58).postgain(1)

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
})).gain(level({menu: 0.053, drive: 0.13, final: 0.167})).fmap(byDrum({subdrop: 1.94, swell156: 1})).pan(0.45).postgain(1)

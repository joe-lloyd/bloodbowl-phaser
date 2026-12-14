setcpm(156 / 4)
samples('./audio/strudel.json')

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
})).s("pulse").pw(0.36).clip(.9).attack(.002).decay(.6).sustain(.3).release(.02).delay(0.15).delaytime(DOTTED_EIGHTH).delayfeedback(.33).gain(level({menu: 0.15, drive: 0.146, final: 0.163}, {G: 0.4, H: 0.45, S: 0.4, V: 0.55, W: 0.5})).pan(0.43).postgain(1)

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
})).s("pulse").pw(0.36).clip(.9).attack(.002).decay(.6).sustain(.3).release(.02).delay(0.15).delaytime(DOTTED_EIGHTH).delayfeedback(.33).gain(level({menu: 0.048, drive: 0.047, final: 0.052}, {H: 0.45, V: 0.55})).pan(0.74).postgain(1)

chipLow: note(part({
  L: "<[f4 f#4 d4 ~] [f#4 d4 c#4 g#3] [a3 d4 a3 g#3] [f3 d3 g#3 f3]>",
  R: 'L',
  C: 'L',
  F: 'L',
  X: 'L',
})).s("pulse").pw(0.36).clip(.9).attack(.002).decay(.6).sustain(.3).release(.02).delay(0.15).delaytime(DOTTED_EIGHTH).delayfeedback(.33).gain(level({menu: 0.069, drive: 0.067, final: 0.075})).pan(0.66).postgain(1)

chipArp: note(part({
  F: `<
    [~ c#4 ~ g#4 ~ c#5 ~ g#4 ~ c#4 ~ c#5 ~ g#4 ~ c#4]
    [~ c#5 ~ f#5 ~ c#5 ~ f#4 ~ f#5 ~ c#5 ~ f#4 ~ f#4]
    [~ d5 ~ a4 ~ d4 ~ d5 ~ a4 ~ d4 ~ d4 ~ a4]
    [~ g#4 ~ c#4 ~ c#5 ~ g#4 ~ c#4 ~ c#4 ~ g#4 ~ c#5]
  >`,
})).s("pulse").pw(0.36).clip(.9).attack(.002).decay(.6).sustain(.3).release(.02).delay(0.15).delaytime(DOTTED_EIGHTH).delayfeedback(.33).gain(level({menu: 0.036, drive: 0.035, final: 0.039})).postgain(1)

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
})).s("sine").fm(1.2).fmh(2).fmdecay(.06).fmsustain(.15).decay(.25).sustain(.55).attack(.004).release(.03).hpf(185).lpf(6800).pdecay(.007).delay(0.25).delaytime(DOTTED_EIGHTH).delayfeedback(.33).penv(part({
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
})).gain(level({menu: 0.084, drive: 0.164, final: 0.197}, {A: 0.8, H: 0.9, L: 0.1, R: 0.45})).postgain(1)

scream: note(part({
  L: "<[f7 ~ ~ f7 ~ c#7 ~ ~] [~ ~ ~ ~ ~ a6 g#6 ~] [a6 ~ ~ c#7 ~ ~ g#6 ~] [~ ~ ~ f6 ~ f#6 f6 ~]>",
  R: 'L',
  C: 'L',
  F: "<[f7 ~ ~ f7 ~ c#7 ~ ~] [~ ~ ~ ~ ~ a6 ~ ~] [~ ~ ~ c#7 ~ ~ ~ ~] [f6 ~ ~ f6 ~ f#6 ~ ~]>",
})).s("sine").fm(1.6).fmh(1.5).fmdecay(.2).fmsustain(.4).vib(6.8).vibmod(.36).attack(.004).release(.03).hpf(185).lpf(6800).penv(-7).pdecay(.03).delay(0.15).delaytime(DOTTED_EIGHTH).delayfeedback(.33).gain(level({menu: 0, drive: 0, final: 0.136}, {L: 0.1, R: 0.45})).pan(0.71).postgain(1)

sitar: note(part({
  I: "<~ [~ ~ ~ f#4 f4 d4 ~ f4] ~ [~ ~ ~ f4 d4 ~ c#4 ~]>",
  G: `<
    [c#5 ~ ~ d5 c#5 ~ g#4 ~]
    [a4 ~ g#4 f#4 ~ ~ d4 ~]
    [f4 ~ ~ f#4 g#4 ~ c#5 ~]
    [b4 ~ a4 g#4 f#4 ~ f4 d4]
  >`,
  V: "<[c#5 ~ ~ d5 ~ ~ ~ ~] [a4 ~ g#4 f#4 ~ ~ ~ ~] [f4 ~ ~ f#4 ~ ~ ~ ~] [b4 ~ a4 g#4 ~ ~ ~ ~]>",
  A: 'I',
  H: "<[f4 ~ f4 d4] [c#4 a3] [a3 c#4] [f3 f#3]>",
  L: `<
    [[f5,c#3] ~ f#5 [f5,c#3] d5 c#5 c#3 d5]
    [[f#5,c#3] f5 d5 c#3 c#5 a4 [g#4,c#3] f#4]
    [[a4,c#3] b4 d5 [c#5,c#3] a4 ~ [g#4,c#3] f#4]
    [[f4,c#3] ~ d4 [f4,c#3] g#4 f#4 [f4,c#3] d4]
  >`,
  R: `<
    [[f5,f4,c#3] ~ [f#5,f#4] [f5,c#3] [d5,d4] c#5 c#3 d5]
    [[f#5,f#4,c#3] f5 [d5,d4] c#3 [c#5,c#4] a4 [g#4,g#3,c#3] f#4]
    [[a4,a3,c#3] b4 [d5,d4] [c#5,c#3] [a4,a3] ~ [g#4,g#3,c#3] f#4]
    [[f4,f3,c#3] ~ [d4,d3] [f4,c#3] [g#4,g#3] f#4 [f4,f3,c#3] d4]
  >`,
  C: 'R',
  S: `<
    [g#4 ~ c#5 ~ d5 c#5 ~ ~]
    [d5 ~ ~ a4 g#4 f#4 ~ ~]
    [g#4 ~ f#4 f4 ~ d4 f4 ~]
    [f#4 ~ f4 d4 c#4 ~ ~ ~]
  >`,
  W: "<c#5 d5 c#5 [~ ~ ~ g#4]>",
  W2: "<[c#5 ~ ~ g#4] [d5 a4] [c#5 g#4] [~ ~ ~ ~ ~ ~ f4 g#4]>",
  W3: "<[c#5 ~ g#4 c#5] [d5 ~ a4 d5] [c#5 ~ f5 d5] [c#5 ~ ~ ~ ~ ~ g#4 d4]>",
  F: `<
    [f5 ~ f#5 f5 d5 c#5 ~ d5]
    [f#5 f5 d5 ~ c#5 a4 g#4 f#4]
    [a4 b4 d5 c#5 a4 ~ g#4 f#4]
    [f4 ~ d4 f4 g#4 f#4 f4 d4]
  >`,
  X: 'F',
})).s("gm_sitar:1").delay(0.15).delaytime(DOTTED_EIGHTH).delayfeedback(.33).gain(level({menu: 0.139, drive: 0.144, final: 0.156}, {G: 1.55, H: 0.7, S: 1.55, V: 1.25, W: 1.4})).pan(0.45).postgain(1)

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
})).s("cleangtr").delay(0.25).delaytime(DOTTED_EIGHTH).delayfeedback(.33).gain(level({menu: 0.086, drive: 0.082, final: 0.078}, {G: 1.9, I: 2.75, S: 1.9})).velocity("[1.25 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1]").postgain(1)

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
})).s("triangle").lpf(1800).attack(.13).release(.31).gain(level({menu: 0.014, drive: 0.014, final: 0.013})).pan(0.61).postgain(1)

rhodes: note(part({
  R: `<
    [f4 ~ f#4 f4 d4 c#4 ~ d4]
    [f#4 f4 d4 ~ c#4 a3 g#3 f#3]
    [a3 b3 d4 c#4 a3 ~ g#3 f#3]
    [f3 ~ d3 f3 g#3 f#3 f3 d3]
  >`,
  C: 'R',
  H2: 'R',
})).s("gm_epiano1:1").delay(0.25).delaytime(DOTTED_EIGHTH).delayfeedback(.33).gain(level({menu: 0.102, drive: 0.098, final: 0.093}, {C: 0.8, H2: 0.7})).pan(0.69).postgain(1)

flute: note(part({
  C: `<
    [f5@2 ~ f5 ~ c#5@2 ~, ~ ~ f#5 ~ d5 ~ ~ d5]
    [f#5 ~ d5@2 ~ a4 ~ f#4, ~ f5 ~ ~ c#5 ~ g#4 ~]
    [a4 ~ d5 ~ a4@2 ~ f#4, ~ b4 ~ c#5 ~ ~ g#4 ~]
    [f4@2 ~ f4 ~ f#4 ~ d4, ~ d4 g#4 f4]
  >`,
  H2: 'C',
})).s("gm_flute:2").delay(0.25).delaytime(DOTTED_EIGHTH).delayfeedback(.33).gain(level({menu: 0.073, drive: 0.07, final: 0.066}, {H2: 0.9})).pan(0.32).postgain(1)

pizzicato: note(part({
  C: `<
    [f4 ~ f#4 f4 d4 c#4 ~ d4]
    [f#4 f4 d4 ~ c#4 a3 g#3 f#3]
    [a3 b3 d4 c#4 a3 ~ g#3 f#3]
    [f3 ~ d3 f3 g#3 f#3 f3 d3]
  >`,
})).s("gm_pizzicato_strings:2").delay(0.25).delaytime(DOTTED_EIGHTH).delayfeedback(.33).gain(level({menu: 0.062, drive: 0.06, final: 0.056})).pan(0.69).postgain(1)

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
})).s("gm_fretless_bass:0").delay(0.25).delaytime(DOTTED_EIGHTH).delayfeedback(.33).gain(level({menu: 0.044, drive: 0.06, final: 0.073}, {W: 0.85})).velocity("[1 1 1 1 1 1 1.1 1 0.9 1 0.9 1 1 1 1 1]").postgain(1)

slap: note(part({
  G: "<[~ ~ ~ g#1 ~ ~ ~ ~] [d1 ~ ~ ~ ~ ~ ~ d1] [~ ~ ~ g#1 ~ ~ ~ ~] [~ ~ ~ b1 ~ ~ ~ ~]>",
  V: 'G',
  S: 'G',
  W: "<[c#1 ~@8 g#1 ~@6] [d1 ~@8 a1 ~@6] [c#1 ~@8 g#1 ~@6]!2>",
})).s("gm_slap_bass_1:2").delay(0.25).delaytime(DOTTED_EIGHTH).delayfeedback(.33).gain(level({menu: 0.033, drive: 0.046, final: 0.056}, {G: 1.15, S: 1.15, V: 1.15})).postgain(1)

pop: note(part({
  G: "<~ [~ d2 ~ ~] [~ c#2] [~ f#2]>",
  V: 'G',
  S: 'G',
  W: "<[~@4 c#2 ~@6 c#2 ~@4] [~@4 d2 ~@6 d2 ~@4] [~@4 c#2 ~@6 c#2 ~@4]!2>",
})).s("gm_slap_bass_2:1").delay(0.25).delaytime(DOTTED_EIGHTH).delayfeedback(.33).gain(level({menu: 0.023, drive: 0.031, final: 0.038}, {G: 1.15, S: 1.15, V: 1.15})).postgain(1)

riff: note(part({
  I: `<
    [c#1@5 ~@13 c#1@5 ~ c#1@5 ~@10 c#1@5 ~@3 d1]
    [~@18 d1@5 ~ d1@5 ~@10 d1@5 ~@3 c#1]
    [~@18 c#1@5 ~ c#1@5 ~@10 c#1@5 ~@3 b1]
    [~@3 b1@2 b1 b1@2 b1@2 ~ b1@2 ~ b1@2]
  >`,
  V: `<
    [c#1@5 ~@4 c#1@5 ~@4 c#1@5 ~@7 c#1@5 ~ c#1@5 ~ c#1@5 d1]
    [~@3 d1@2 ~ d1@2 d1 d1@2 ~ d1@2 ~ d1, ~@47 c#1]
    [~@3 c#1@5 ~ c#1@5 ~@4 c#1@5 ~@4 c#1@5 ~@4 c#1@3 c#1@5 ~@3 b1]
    [~@9 b1@5 ~ b1@3 b1@5 ~ b1@5 ~@4 b1@5 ~@4 b1@5 c#1]
  >`,
  A: `<
    [~@9 c#1@5 ~@4 c#1@5 ~@7 c#1@5 ~ c#1@5 ~ c#1@5 d1]
    [~@3 d1@2 ~ d1@2 d1 d1@2 ~ d1@2 ~ d1, ~@47 c#1]
    [~@3 c#1@5 ~ c#1@5 ~@4 c#1@5 ~@4 c#1@5 ~@4 c#1@3 c#1@5 ~@3 b1]
    [~@9 b1@5 ~ b1@3 b1@5 ~ b1@5 ~@4 b1@5 ~@4 b1@5 c#1]
  >`,
  H: `<
    [~@9 c#1@5 ~@4 c#1@5 ~@7 c#1@5 ~ c#1@5 ~ c#1@5 f#1]
    [~@3 f#1@2 ~ f#1@2 f#1 f#1@2 ~ f#1@2 ~ f#1, ~@47 d1]
    [~@3 d1@5 ~ d1@5 ~@4 d1@5 ~@4 d1@5 ~@4 d1@3 d1@5 ~@3 c#1]
    [~@9 c#1@5 ~ c#1@3 c#1@5 ~ c#1@5 ~@4 c#1@5 ~@4 c#1@5 f#1]
  >`,
  L: `<
    [c#1@7 ~@11 c#1@5 ~ c#1@5 ~@4 c#1@3 c#1@5 ~ c#1@5 f#1]
    [~@3 f#1@2 ~ f#1 f#1 f#1@2 ~@2 f#1@2 f#1@2]
    [d1@7 ~@2 d1@5 ~@4 d1@5 ~ d1@5 ~@4 d1@5 ~@4 d1@5 c#1]
    [~@2 c#1 c#1 c#1@2 c#1@2 c#1@2 ~ c#1@2 ~ c#1 c#1, ~@47 c#1]
  >`,
  R: `<
    [~@18 c#1@5 ~ c#1@5 ~@4 c#1@3 c#1@5 ~ c#1@5 f#1]
    [~@3 f#1@2 ~ f#1 f#1 f#1@2 ~@2 f#1@2 f#1@2]
    [d1@7 ~@2 d1@5 ~@4 d1@5 ~ d1@5 ~@4 d1@5 ~@4 d1@5 c#1]
    [~@2 c#1 c#1 c#1@2 c#1@2 c#1@2 ~ c#1@2 ~ c#1 c#1, ~@47 c#1]
  >`,
  C: 'R',
  A2: 'V',
  H2: `<
    [~@9 c#1@5 ~@4 c#1@5 ~@7 c#1@5 ~ c#1@5 ~ c#1@5 f#1]
    [~@3 f#1@2 ~ f#1@2 f#1 f#1@2 ~ f#1@2 ~ f#1, ~@47 d1]
    [~@3 d1@5 ~ d1@5 ~@4 d1@5 ~@4 d1@5 ~@4 d1@3 d1@5 ~@3 c#1]
    [~@3 c#1@2 c#1 c#1@2 c#1@2 ~ c#1@2 ~ c#1@2]
  >`,
  F: `<
    [c#1@7 ~@11 c#1@5 ~ c#1@5 ~@4 c#1@3 c#1@5 ~ c#1@5 f#1]
    [~@3 f#1@2 ~ f#1 f#1 f#1@2 ~@2 f#1@2 f#1@2]
    [d1@7 ~@2 d1@5 ~@4 d1@5 ~ d1@5 ~@4 d1@5 ~@4 d1@5 c#1]
    [~@2 c#1 c#1 c#1@2 c#1@2 c#1@2 ~ c#1@2 ~ c#1 c#1]
  >`,
  X: 'F',
})).s("bassvi_palm").clip(1).decay(0.4).sustain(0).gain(level({menu: 0.615, drive: 1.24, final: 1.4}, {L: 0.65, V: 0.75})).velocity("[1.15 1 1 1]*4").layer(x => x.n(0).pan(.05), x => x.n(1).pan(.95)).postgain(1)

ring: note(part({
  I: "<~!3 [~@47 c#1, ~@47 f#1]>",
  G: "<[~@47 d1] [~@47 c#1] [~@47 b1] ~>",
  L: "<c#1 [~@24 f#1@12 ~@11 d1] ~ [~@24 c#1@9 ~@14 f#1]>",
  R: 'L',
  C: "<c#1 [~@24 f#1@12 ~@11 d1] ~ [~@24 c#1@9 ~@14 c#1, ~@47 f#1]>",
  S: 'G',
  H2: "<~!3 [~@47 c#1]>",
  F: "<~ [~@24 f#1@12 ~@11 d1] ~ [~@24 c#1@9 ~@14 c#1]>",
  X: "<~ [~@24 f#1@12 ~@11 d1] ~ [~ c#1]>",
})).s("bassvi_ring").clip(1).decay(3).sustain(0).gain(level({menu: 0.272, drive: 0.908, final: 1.08}, {C: 0.75, G: 0.3, I: 0.2, L: 0.65, S: 0.3})).layer(x => x.n(0).pan(.05), x => x.n(1).pan(.95)).postgain(1)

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
  A: `<
    [~ c#1 ~@2 c#1 ~@2 c#1 ~@8]
    [~ d1 ~@2 d1 ~@5 d1 ~@2 d1 ~@2]
    [~@4 c#1 ~@2 c#1 ~@2 c#1 ~@3 c#1 ~]
    [~@3 b1@3 ~@21 b1@3 ~@6 b1@3 ~@8 c#2]
  >`,
  H: `<
    [~@3 c#1@3 ~@6 c#1@3 ~@3 c#2@4 ~@8 c#2@4 ~@2 c#2@4 ~@2 c#2@4 ~ f#2, ~@7 c#1 ~@8]
    [~@3 f#1@3 ~@6 f#1@3 ~@3 f#2@4 ~@2 f#2@4 ~@2 f#1@3 ~@3 f#2@4 ~@7 d2, ~@13 f#1 ~@2]
    [~@12 d1@3 ~@3 d2@4 ~@8 d1@3 ~@3 d2@4 ~@2 d1@3 ~@2 c#2, ~@7 d1 ~@8]
    [~@3 c#1@3 ~@12 c#2@4 ~@2 c#2@4 ~@8 c#1@3 ~@3 c#2@4 ~ f#2, ~@9 c#1 ~@6]
  >`,
  L: "<[~@9 c#1 ~@6] [~ f#1 ~@2 f#1 ~@11] [~@4 d1 ~@4 d1 ~@2 d1 ~@3] [~ ~ ~ c#1]>",
  R: 'L',
  C: 'L',
  H2: `<
    [~@3 c#1@3 ~@6 c#1@3 ~@3 c#2@4 ~@8 c#2@4 ~@2 c#2@4 ~@2 c#2@4 ~ f#2, ~@7 c#1 ~@8]
    [~@3 f#1@3 ~@6 f#1@3 ~@3 f#2@4 ~@2 f#2@4 ~@2 f#1@3 ~@3 f#2@4 ~@7 d2, ~@13 f#1 ~@2]
    [~@12 d1@3 ~@3 d2@4 ~@8 d1@3 ~@3 d2@4 ~@2 d1@3 ~@2 c#2, ~@7 d1 ~@8]
    [~@3 c#1@3 ~@12 c#2@4 ~@2 c#2@4 ~@8 c#1@3 ~@3 c#2@4 ~ c#2, ~@9 c#1 ~@6]
  >`,
  F: `<
    [~@18 c#2@4 ~@2 c#2@4 ~@8 c#2@4 ~@2 c#2@4 ~ f#2, ~@9 c#1 ~@6]
    [~@3 f#1@3 ~@6 f#1@3 ~@3 f#2@4 ~@2 f#2@4 ~@8 f#2@4 ~@2 f#2@4 ~ d2]
    [~@12 d1@3 ~@3 d2@4 ~@2 d2@4 ~@8 d1@3 ~@3 d2@4 ~ c#2, ~@9 d1 ~@6]
    [~@6 c#2@4 ~@2 c#2@4 ~@2 c#2@4 ~@2 c#2@4 ~@8 c#1@3 ~@3 c#2@4 ~ c#2]
  >`,
  X: `<
    [~@18 c#2@4 ~@2 c#2@4 ~@8 c#2@4 ~@2 c#2@4 ~ f#2, ~@9 c#1 ~@6]
    [~@3 f#1@3 ~@6 f#1@3 ~@3 f#2@4 ~@2 f#2@4 ~@8 f#2@4 ~@2 f#2@4 ~ d2]
    [~@12 d1@3 ~@3 d2@4 ~@2 d2@4 ~@8 d1@3 ~@3 d2@4 ~ c#2, ~@9 d1 ~@6]
    [~ c#2 c#2 c#2 c#2 ~ c#1 c#2]
  >`,
})).s("bassvi_palm").clip(1).decay(0.4).sustain(0).gain(level({menu: 0, drive: 0.076, final: 1.26}, {F: 0.75, H: 0.45, H2: 0.5, L: 0.65, V: 0.75, X: 0.75})).layer(x => x.n(0).pan(.05), x => x.n(1).pan(.95)).postgain(1)

chug: note(part({
  C: "<~!3 [~@47 c#1]>",
  S: 'C',
  W: `<
    [~@18 c#1@5 ~@7 c#1@5 ~@12 d1]
    [~@9 d1@5 ~@4 d1@5 ~@7 d1@5 ~ d1@5 ~ d1@5 c#1]
    [~@9 c#1@3 c#1@3 ~@3 c#1@3 ~@6 c#1@3 c#1@3 ~@3 c#1@3 ~@3 c#1@3 ~@2 c#1]
    [~@3 c#1@3 ~@3 c#1@3 c#1@3 ~@3 c#1@3 c#1@3 ~@3 c#1@3 c#1@3 c#1@3 ~@11 c#1]
  >`,
  W3: `<
    [~@18 c#1@5 ~@7 c#1@5 ~@12 d1]
    [~@9 d1@5 ~@4 d1@5 ~@7 d1@5 ~ d1@5 ~ d1@5 c#1]
    [~@9 c#1@3 c#1@3 ~@3 c#1@3 ~@6 c#1@3 c#1@3 ~@3 c#1@3 ~@3 c#1@3 ~@2 c#1]
    [~ c#1 ~ c#1 c#1 ~ c#1 c#1 ~ c#1 c#1 c#1 ~@4]
  >`,
})).s("chug").clip(1).decay(0.45).sustain(0).gain(level({menu: 0.931, drive: 1.72, final: 2.59}, {C: 0.5})).layer(x => x.n(0).pan(.05), x => x.n(1).pan(.95)).postgain(1)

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
})).s("synthbass").clip(1).lpf(1300).gain(level({menu: 0.149, drive: 0.207, final: 0.208}, {W: 1.35})).velocity("[1.15 1 1 1 1 1 1 1 1.15 1 1 1 1.15 1 1 1]").postgain(1)

drums: s(part({
  I: `<
    [powerkick ~@17 powerkick ~@5 [powerkick,powersnare] ~@22 powerkick]
    [~ ~ ~ powerkick [powersnare,powerkick] ~ ~ ~]
    [powerkick ~@17 powerkick ~@5 [powerkick,powersnare] ~@14 powerkick ~@7 powerkick]
    [~@3 powerkick ~ powerkick powerkick ~ [powersnare,powerkick] ~@2 powerkick powersnare tomhi [tommid,powerkick] tomlow]
  >`,
  G: `<
    [powerkick ~@17 [hat,powerkick] ~@5 [snare,powersnare] ~@5 powerkick ~@11 [halfhat,powerkick] ~@4 powerkick]
    [~@18 [hat,powerkick] ~@5 [powersnare,snare] ~@5 powerkick ~@11 [halfhat,powerkick] ~@4 powerkick]
    [~@18 [hat,powerkick] ~@5 [powersnare,snare] ~@5 powerkick ~@11 [powerkick,halfhat] ~@4 powerkick]
    [~ ~ ~ [powerkick,hat] [powersnare,snare] powerkick ~ [powerkick,halfhat]]
  >`,
  V: `<
    [powerkick ~@2 powerkick ~@2 powerkick ~@2 powerkick ~@2 powersnare ~@5 powerkick ~@5 powerkick ~@2 powerkick ~@2 powerkick ~@2 powerkick ~@2 [powerkick,powersnare] ~@5 powerkick ~@4 powerkick]
    [~@9 powerkick ~@2 powersnare ~@5 powerkick ~@5 powerkick ~@2 powerkick ~@8 [powerkick,powersnare] ~@8 powerkick ~ powerkick]
    [~ powerkick powerkick powerkick powersnare ~ powerkick ~ powerkick powerkick powerkick powerkick [powersnare,powerkick] powerkick ~@2]
    [powerkick ~@8 powerkick ~@2 powersnare ~@2 powerkick ~@2 powerkick ~@5 powerkick ~@8 powerkick ~@2 powersnare ~@2 tomhi ~@2 [powerkick,tommid] ~@2 tomlow ~ powerkick]
  >`,
  A: `<
    [~@3 powerkick ~@2 powerkick ~@2 powerkick ~@2 powersnare ~@5 powerkick ~@5 powerkick ~@2 powerkick ~@2 powerkick ~@2 powerkick ~@2 [powerkick,powersnare] ~@5 powerkick ~@4 powerkick]
    [~@9 powerkick ~@2 powersnare ~@5 powerkick ~@5 powerkick ~@2 powerkick ~@8 [powersnare,powerkick] ~@8 powerkick ~ powerkick]
    [~ powerkick powerkick powerkick powersnare ~ powerkick ~ powerkick powerkick powerkick powerkick [powerkick,powersnare] powerkick ~@2]
    [powerkick ~@8 powerkick ~@2 powersnare ~@2 powerkick ~@2 powerkick ~@5 powerkick ~@8 powerkick ~@2 powersnare ~@2 tomhi ~@2 [powerkick,tommid] ~@2 tomlow ~ powerkick]
  >`,
  H: `<
    [~@3 powerkick ~@2 powerkick ~@2 powerkick ~@2 powersnare ~@5 powerkick ~@5 powerkick ~@2 powerkick ~@2 powerkick ~@2 powerkick ~@2 [powersnare,powerkick] ~@5 powerkick ~@4 powerkick]
    [~@9 powerkick ~@2 powersnare ~@5 powerkick ~@5 powerkick ~@2 powerkick ~@8 [powersnare,powerkick] ~@8 powerkick ~ powerkick]
    [~ powerkick powerkick powerkick powersnare ~ powerkick ~ powerkick powerkick powerkick powerkick [powerkick,powersnare] powerkick ~@2]
    [powerkick ~@8 powerkick ~@2 powersnare ~@2 powerkick ~@2 powerkick ~@5 powerkick ~@8 powerkick ~@2 powersnare ~@2 tomhi ~@2 [tommid,powerkick] ~@2 tomlow ~ powerkick]
  >`,
  L: `<
    [~@9 powerkick ~@2 powersnare ~@5 powerkick ~@5 powerkick ~@5 powerkick ~@5 [powerkick,powersnare] ~@5 powerkick ~@4 powerkick]!2
    [~@3 powerkick powersnare ~ powerkick ~ powerkick ~ powerkick ~ powersnare ~ powerkick ~]
    [powerkick ~@8 powerkick ~@2 [powersnare,powerkick] ~@5 powerkick ~@5 powerkick ~@5 powerkick ~@5 powersnare ~@5 powerkick ~@4 powerkick]
  >`,
  R: `<
    [~@3 powerkick ~@2 powerkick ~@2 powerkick ~@2 powersnare ~@5 powerkick ~@2 powerkick ~@2 powerkick ~@2 snare ~@2 powerkick ~@2 powerkick ~@2 [powerkick,powersnare] ~@5 powerkick ~@4 powerkick]
    [~@6 powerkick ~@2 powerkick ~@2 [powerkick,powersnare] ~@2 powerkick ~@2 snare ~@2 powerkick ~@2 powerkick ~@2 powerkick ~@2 powerkick ~@2 powerkick ~@2 [powerkick,powersnare] ~@5 powerkick ~@2 powerkick ~ powerkick]
    [~ powerkick [powerkick,snare] ~ powersnare powerkick powerkick powerkick powerkick ~ powerkick ~ [powerkick,powersnare] powerkick powerkick powerkick]
    [powerkick ~@2 powerkick ~@5 powerkick ~@2 [powerkick,powersnare] ~@5 powerkick ~@2 powerkick ~@2 powerkick ~@2 powerkick ~@2 powerkick ~@2 snare ~@2 [powerkick,powersnare] ~@2 tomhi ~@2 tommid ~@2 [tomlow,powerkick] ~ powerkick]
  >`,
  C: `<
    [~@3 powerkick ~@2 powerkick ~@2 powerkick ~@2 powersnare ~@5 powerkick ~@2 powerkick ~@2 powerkick ~@2 snare ~@2 powerkick ~@2 powerkick ~@2 [powerkick,powersnare] ~@5 powerkick ~@4 powerkick]
    [~@6 powerkick ~@2 powerkick ~@2 [powerkick,powersnare] ~@2 powerkick ~@2 snare ~@2 powerkick ~@2 powerkick ~@2 powerkick ~@2 powerkick ~@2 powerkick ~@2 [powerkick,powersnare] ~@5 powerkick ~@2 powerkick ~ powerkick]
    [~@3 powerkick ~@2 [powerkick,snare] ~@5 powersnare ~@2 powerkick ~@2 powerkick ~@2 powerkick ~@2 powerkick ~@5 powerkick ~@5 [powerkick,powersnare] ~@2 powerkick ~@2 powerkick ~@2 powerkick ~ powerkick]
    [~@3 powerkick ~@5 powerkick ~@2 [powerkick,powersnare] ~@5 powerkick ~@2 powerkick ~@2 powerkick ~@2 powerkick ~@2 powerkick ~@2 snare ~@2 [powerkick,powersnare] ~@2 tomhi ~@2 tommid ~@2 [tomlow,powerkick] ~ powerkick]
  >`,
  S: `<
    [~@18 [powerkick,hat] ~@5 [powersnare,snare] ~@5 powerkick ~@11 [powerkick,halfhat] ~@4 powerkick]
    [~@18 [hat,powerkick] ~@5 [snare,powersnare] ~@5 powerkick ~@11 [halfhat,powerkick] ~@4 powerkick]
    [~@18 [powerkick,hat] ~@5 [powersnare,snare] ~@5 powerkick ~@11 [halfhat,powerkick] ~@4 powerkick]
    [~@18 [powerkick,hat] ~@5 [snare,powersnare] ~@5 powerkick ~@11 [halfhat,powerkick] ~@4 powerkick]
  >`,
  W: `<
    [~@18 powerkick ~@5 powersnare ~@5 powerkick ~@16 powerkick]
    [~@9 powerkick ~@8 powerkick ~@5 powersnare ~@5 powerkick ~@5 powerkick ~@5 powerkick ~@4 powerkick]
    [~@9 powerkick ~@2 powerkick ~@5 powerkick ~@5 powersnare ~@2 powerkick ~@2 powerkick ~@5 powerkick ~@5 powerkick ~@4 powerkick]
    [~@3 powerkick ~@5 powerkick ~@2 powerkick ~@5 powerkick ~@2 powerkick ~@2 powersnare ~@2 [powerkick,tomhi] ~@2 [powerkick,tommid] ~@2 [powerkick,tomlow] ~@13 powerkick]
  >`,
  W2: `<
    [~ ~ ~ powerkick powersnare powerkick ~ ~]
    [powerkick ~@8 powerkick ~@8 powerkick ~@5 powersnare ~@5 powerkick ~@5 powerkick ~@5 powerkick ~@4 powerkick]
    [~@9 powerkick ~@2 powerkick ~@5 powerkick ~@5 powersnare ~@2 powerkick ~@2 powerkick ~@5 powerkick ~@5 powerkick ~@4 powerkick]
    [~@3 powerkick ~@5 powerkick ~@2 powerkick ~@5 powerkick ~@2 powerkick ~@2 powersnare ~@2 [powerkick,tomhi] ~@2 [powerkick,tommid] ~@2 [powerkick,tomlow] ~@13 powerkick]
  >`,
  W3: `<
    [~@6 powerkick ~@2 powerkick ~@8 powerkick ~@2 powerkick ~@2 powersnare ~@5 powerkick ~@2 powerkick ~@8 powerkick ~@4 powerkick]
    [~ powerkick ~ powerkick powerkick ~ powerkick powerkick powersnare ~ powerkick powerkick powerkick ~ powerkick powerkick]
    [powerkick ~@2 powerkick ~@5 powerkick ~@2 powerkick ~@2 powerkick ~@2 powerkick ~@2 powerkick ~@2 powersnare ~@2 powerkick ~@2 powerkick ~@2 powerkick ~@2 powerkick ~@2 powerkick ~@2 powerkick ~@2 powerkick ~ powerkick]
    [~ powerkick powerkick powerkick powerkick powerkick powerkick powerkick [powersnare,powerkick] [tomhi,powerkick] [tommid,powerkick] [powerkick,tomlow] [powersnare,powerkick] snare [tomhi,powerkick] [tomlow,powerkick]]
  >`,
  A2: `<
    [powerkick ~@2 powerkick ~@2 powerkick ~@2 powerkick ~@2 powersnare ~@5 powerkick ~@5 powerkick ~@2 powerkick ~@2 powerkick ~@2 powerkick ~@2 [powersnare,powerkick] ~@5 powerkick ~@4 powerkick]
    [~@3 powerkick powersnare ~ powerkick ~ powerkick powerkick ~@2 [powerkick,powersnare] ~@2 powerkick]
    [powerkick ~@2 powerkick ~@2 powerkick ~@2 powerkick ~@2 powersnare ~@5 powerkick ~@5 powerkick ~@2 powerkick ~@2 powerkick ~@2 powerkick ~@2 [powerkick,powersnare] ~@2 powerkick ~@7 powerkick]
    [~@9 powerkick ~@2 powersnare ~@2 powerkick ~@2 powerkick ~@5 powerkick ~@8 powerkick ~@2 powersnare ~@2 tomhi ~@2 [tommid,powerkick] ~@2 tomlow ~ powerkick]
  >`,
  H2: `<
    [~@3 powerkick ~@2 powerkick ~@2 powerkick ~@2 powersnare ~@5 powerkick ~@5 powerkick ~@2 powerkick ~@2 powerkick ~@2 powerkick ~@2 [powerkick,powersnare] ~@5 powerkick ~@4 powerkick]
    [~@9 powerkick ~@2 powersnare ~@5 powerkick ~@5 powerkick ~@2 powerkick ~@8 [powerkick,powersnare] ~@8 powerkick ~ powerkick]
    [~@3 powerkick ~@2 powerkick ~@2 powerkick ~@2 powersnare ~@5 powerkick ~@5 powerkick ~@2 powerkick ~@2 powerkick ~@2 powerkick ~@2 [powerkick,powersnare] ~@2 powerkick ~@7 powerkick]
    [~@9 powerkick ~@2 powersnare ~@2 powerkick ~@2 powerkick ~@5 powerkick ~@8 powerkick ~@2 powersnare ~@2 tomhi ~@2 [tommid,powerkick] ~@2 tomlow ~ powerkick]
  >`,
  F: `<
    [~@3 powerkick ~@2 powerkick ~@2 powerkick ~@2 [powerkick,powersnare] ~@5 powerkick ~@2 powerkick ~@2 powerkick ~@2 snare ~@2 powerkick ~@2 powerkick ~@2 [powerkick,powersnare] ~@5 powerkick ~@4 powerkick]
    [~@6 powerkick ~@2 powerkick ~@2 [powerkick,powersnare] ~@2 powerkick ~@2 snare ~@2 powerkick ~@2 powerkick ~@2 powerkick ~@2 powerkick ~@2 powerkick ~@2 [powerkick,powersnare] ~@5 powerkick ~@2 powerkick ~ powerkick]
    [~@3 powerkick ~@2 [powerkick,snare] ~@5 [powerkick,powersnare] ~@2 powerkick ~@2 powerkick ~@2 powerkick ~@2 powerkick ~@5 powerkick ~@5 [powerkick,powersnare] ~@2 powerkick ~@2 powerkick ~@2 powerkick ~ powerkick]
    [~@3 powerkick ~@5 powerkick ~@2 [powerkick,powersnare] ~@5 powerkick ~@2 powerkick ~@2 powerkick ~@2 powerkick ~@2 powerkick ~@2 snare ~@2 [powerkick,powersnare] ~@2 tomhi ~@2 tommid ~@2 [tomlow,powerkick] ~ powerkick]
  >`,
  X: `<
    [~@3 powerkick ~@2 powerkick ~@2 powerkick ~@2 powersnare ~@5 powerkick ~@5 powerkick ~@2 powerkick ~@2 powerkick ~@2 powerkick ~@2 [powerkick,powersnare] ~@5 powerkick ~@4 powerkick]
    [~@9 powerkick ~@2 powersnare ~@5 powerkick ~@2 powerkick ~@2 powerkick ~@11 [powerkick,powersnare] ~@5 powerkick ~@4 powerkick]
    [~@3 powerkick ~@2 powerkick ~@2 powerkick ~@2 powersnare ~@5 powerkick ~@5 powerkick ~@2 powerkick ~@2 powerkick ~@2 powerkick ~@2 powersnare ~@5 powerkick ~@4 powerkick]
    [~@2 powerkick powerkick [powerkick,powersnare] ~ powerkick ~ powerkick ~@2 powerkick powersnare tomhi [powerkick,tommid] [tomlow,powerkick]]
  >`,
})).gain(level({menu: 0.175, drive: 0.705, final: 0.77}, {G: 0.8, S: 0.8, W2: 0.9, W3: 0.85})).fmap(byDrum({halfhat: 0.16, hat: 0.19, powerkick: 1, powersnare: 1.18, snare: 0.34, tomhi: 0.65, tomlow: 0.9, tommid: 0.8})).velocity("[1.25 1 1 1 1 0.9 1 0.8 1.25 1 1 1 1 1 1 1]").postgain(1)

cymbals: s(part({
  I: `<
    [hat hat hat halfhat hat hat hat halfhat]
    [hat ~@5 hat ~@5 hat ~@5 halfhat ~@5 hat ~@5 hat ~@5 hat ~@5 halfhat ~@4 hat]
    [~@6 hat ~@5 hat ~@5 halfhat ~@5 hat ~@5 hat ~@5 hat ~@5 halfhat ~@4 hat]
    [~@6 hat ~@5 hat ~@5 halfhat ~@5 hat ~@5 hat ~@5 hat ~@5 [halfhat,crash2] ~@4 ridebell]
  >`,
  G: "~ ride ~ ~",
  V: `<
    [~ hat hat halfhat hat hat hat halfhat]
    [hat hat hat halfhat hat hat hat halfhat]!2
    [hat ~@5 hat ~@5 hat ~@5 halfhat ~@5 hat ~@5 hat ~@5 hat ~@5 [crash2,halfhat] ~@4 [crash,ride]]
  >`,
  A: `<
    [~ ride ride halfhat ride ride ride halfhat]
    [ride ~@5 ride ~@5 ride ~@5 halfhat ~@5 ride ~@5 ride ~@5 ride ~@5 halfhat ~@4 ride]
    [~@6 ride ~@5 ride ~@5 halfhat ~@5 ride ~@5 ride ~@5 ride ~@5 halfhat ~@4 ride]
    [~@6 ride ~@5 ride ~@5 halfhat ~@5 ride ~@5 ride ~@5 ride ~@5 [halfhat,crash2] ~@4 [ride,crash]]
  >`,
  H: `<
    [~ ride ride halfhat ride ride ride halfhat]
    [ride ride ride halfhat ride ride ride halfhat]
    [ride ~@5 ride ~@5 ride ~@5 halfhat ~@5 ride ~@5 ride ~@5 ride ~@5 halfhat ~@4 ride]
    [~@6 ride ~@5 ride ~@5 halfhat ~@5 ride ~@5 ride ~@5 ride ~@5 [halfhat,crash2] ~@4 [crash,hat,ride]]
  >`,
  L: `<
    [~@6 hat ~@5 hat ~@5 hat ~@5 hat ~@5 hat ~@5 hat ~@5 hat ~@4 hat]!2
    [~ hat hat hat hat hat hat hat]
    hat*8
  >`,
  R: `<
    [[crash,ride] ride ride halfhat ride ride ride halfhat]
    [ride ride ride halfhat ride ride ride halfhat]!2
    [ride ~@5 ride ~@5 ride ~@5 halfhat ~@5 ride ~@5 ride ~@5 ride ~@5 halfhat ~@4 crash]
  >`,
  C: `<
    [ride ride ride halfhat ride ride ride halfhat]!3
    [ride ~@5 ride ~@5 ride ~@5 halfhat ~@5 ride ~@5 ride ~@5 ride ~@5 halfhat ~@4 china]
  >`,
  S: "<[~ ride ~ ~]!3 [~@12 ride ~@34 ride]>",
  W: `<
    [~@12 ride ~@11 ride ~@11 ride ~@10 ride]
    [~ ride ride ride]
    [ride ~@5 ride ~@5 ride ~@5 ride ~@5 ride ~@5 ride ~@5 ride ~@5 ride ~@4 ride]
    [~@6 ride ~@5 ride ~@5 ride ~@5 ride ~@5 ride ~@16 [ride,china]]
  >`,
  W2: `<
    [~@6 ride ~@5 ride ~@5 ride ~@5 ride ~@5 ride ~@5 ride ~@5 ride ~@4 ride]!3
    [~@6 ride ~@5 ride ~@5 ride ~@5 ride ~@5 ride ~@16 [crash,ride]]
  >`,
  W3: `<
    [~@6 ride ~@5 ride ~@5 ride ~@5 ride ~@5 ride ~@5 ride ~@5 ride ~@4 ride]
    [~ ride ride ride ride ride ride ride]
    ride*8
    [ride ride ride ride ride ride ~ ~]
  >`,
  A2: `<
    [crash ride ride halfhat ride ride ride halfhat]
    [ride ride ride halfhat ride ride ride halfhat]!2
    [ride ~@5 ride ~@5 ride ~@5 halfhat ~@5 ride ~@5 ride ~@5 ride ~@5 [crash2,halfhat] ~@4 ride]
  >`,
  H2: `<
    [crash ride ride halfhat ride ride ride halfhat]
    [ride ride ride halfhat ride ride ride halfhat]
    [ride ~@5 ride ~@5 ride ~@5 halfhat ~@5 ride ~@5 ride ~@5 ride ~@5 halfhat ~@4 ride]
    [~@6 ride ~@5 ride ~@5 halfhat ~@5 ride ~@5 ride ~@5 ride ~@5 [crash2,halfhat] ~@4 ride]
  >`,
  F: `<
    [crash ride ride halfhat ride ride ride halfhat]
    [ride ride ride halfhat ride ride ride halfhat]!3
  >`,
  X: `<
    [[crash,ride] ~@5 ride ~@5 ride ~@5 halfhat ~@5 ride ~@5 ride ~@5 ride ~@5 halfhat ~@4 ride]
    [~@6 ride ~@5 ride ~@5 halfhat ~@5 ride ~@5 ride ~@5 ride ~@5 halfhat ~@4 ride]!2
    [~ ride ride halfhat ride ride ride [crash2,halfhat]]
  >`,
})).gain(level({menu: 0, drive: 0.082, final: 0.093}, {G: 0.85, S: 0.85})).fmap(byDrum({china: 1.84, crash: 1.37, crash2: 0.98, halfhat: 0.64, hat: 0.81, ride: 1, ridebell: 1.51})).velocity("[1.1 1 0.7 1 1.1 1 1 1 1.1 1 0.7 1 1.1 1 1.1 1]").pan(0.33).postgain(1)

blast: s(part({
  I: `<
    [~@12 halfhat ~@11 halfhat ~@11 halfhat ~@10 crash2]!2
    [~ powerkick powerkick powerkick [halfhat,powerkick] powerkick ~ powerkick halfhat powerkick powerkick powerkick [powerkick,halfhat] ~ powerkick powerkick]
    [crash2 powerkick powerkick ~ [halfhat,powerkick] ~@2 powerkick halfhat powerkick powerkick ~ [halfhat,powerkick] powerkick ~ powerkick]
  >`,
  G: "~ ridebell ~ ridebell ~ ridebell ~ ridebell",
  V: `<
    [~@4 [powerkick,halfhat] powerkick ~ powerkick halfhat ~@3 halfhat powerkick ~ powerkick]
    [crash2 powerkick powerkick ~ [powerkick,halfhat] powerkick ~ powerkick halfhat ~ powerkick powerkick halfhat powerkick powerkick ~]
    [crash2 ~ powersnare ~ [halfhat,powerkick] powerkick powersnare powerkick halfhat ~ powersnare ~ halfhat ~ [powerkick,powersnare] powerkick]
    [crash2 ~@2 powerkick ~@2 powerkick ~@5 [halfhat,powerkick] ~@8 powerkick ~@2 halfhat ~@2 powerkick ~@2 powerkick ~@5 [powerkick,halfhat] ~@2 powerkick ~@5 powerkick ~ crash2]
  >`,
  A: `<
    [~@12 [halfhat,powerkick] ~@2 powerkick ~@5 powerkick ~@2 halfhat ~@11 halfhat ~@2 powerkick ~@5 powerkick ~ crash2]
    [~ powerkick powerkick ~ [powerkick,halfhat] powerkick ~ powerkick halfhat ~ powerkick powerkick halfhat powerkick powerkick ~]
    [crash2 ~@5 powersnare ~@5 [powerkick,halfhat] ~@2 powerkick ~@2 powersnare ~@2 powerkick ~@2 halfhat ~@5 powersnare ~@5 halfhat ~@5 [powerkick,powersnare] ~@2 powerkick ~ crash2]
    [~@3 powerkick ~@2 powerkick ~@5 [powerkick,halfhat] ~@8 powerkick ~@2 halfhat ~@2 powerkick ~@2 powerkick ~@5 [powerkick,halfhat] ~@2 powerkick ~@5 powerkick ~ crash2]
  >`,
  H: `<
    [~@6 powersnare ~@5 [powerkick,halfhat] ~@2 powerkick ~@2 powersnare ~@2 powerkick ~@2 halfhat ~@5 powersnare ~@5 halfhat ~@2 powerkick ~@2 powersnare ~@2 powerkick ~ crash2]
    [~ powerkick [powersnare,powerkick] ~ [halfhat,powerkick] powerkick powersnare powerkick halfhat ~ [powerkick,powersnare] powerkick halfhat powerkick [powersnare,powerkick] ~]
    [crash2 ~ powersnare ~ [powerkick,halfhat] powerkick powersnare powerkick halfhat ~ powersnare ~ halfhat ~ [powerkick,powersnare] powerkick]
    [crash2 ~@2 powerkick ~@2 [powersnare,powerkick] ~@5 [halfhat,powerkick] ~@5 powersnare ~@2 powerkick ~@2 halfhat ~@2 powerkick ~@2 [powerkick,powersnare] ~@5 [powerkick,halfhat] ~@2 powerkick ~@2 powersnare ~@2 powerkick ~ crash2]
  >`,
  L: "<~!3 [~@47 ridebell]>",
  R: `<
    [~ powerkick powerkick powerkick ridebell ~ powerkick powerkick ridebell ~ powerkick powerkick ridebell ~ powerkick ~]
    [ridebell ~ powerkick powerkick ridebell powerkick ~ powerkick ridebell powerkick powerkick powerkick ridebell ~ powerkick powerkick]
    [ridebell powerkick powerkick ~ ridebell powerkick powerkick powerkick ridebell ~ powerkick ~ ridebell powerkick powerkick powerkick]
    [ridebell powerkick ~ powerkick ridebell ~ powerkick powerkick ridebell powerkick powerkick ~ ridebell ~@2 powerkick]
  >`,
  C: `<
    [ridebell ~@2 powerkick ~@2 powerkick ~@2 powerkick ~@2 ridebell ~@5 powerkick ~@2 powerkick ~@2 ridebell ~@5 powerkick ~@2 powerkick ~@2 ridebell ~@5 powerkick ~@4 ridebell]
    [~@6 powerkick ~@2 powerkick ~@2 ridebell ~@2 powerkick ~@5 powerkick ~@2 ridebell ~@2 powerkick ~@2 powerkick ~@2 powerkick ~@2 ridebell ~@5 powerkick ~@2 powerkick ~ ridebell]
    [~ powerkick powerkick ~ ridebell powerkick powerkick powerkick ridebell ~ powerkick ~ ridebell powerkick powerkick powerkick]
    [ridebell powerkick ~ powerkick ridebell ~ powerkick powerkick ridebell powerkick powerkick ~ ridebell ~@2 powerkick]
  >`,
  S: `<
    [~ ridebell ~ ridebell ~ ridebell ~ ridebell]!3
    [~@6 ridebell ~@11 ridebell ~@11 ridebell ~@11 ridebell ~@4 tomlow]
  >`,
  W: `<
    [~@12 tomlow ~@11 tomlow ~@11 tomlow ~@10 tomlow]
    [~ tomlow tomlow tomlow]
    [tomlow ~@5 tommid ~@5 tomlow ~@5 tommid ~@5 tomlow ~@5 tommid ~@5 tomlow ~@5 tommid ~@4 tomlow]
    [~ tommid tomlow tommid tomlow tommid ~ ~]
  >`,
  W2: `<
    [tomlow ~@11 tomlow ~@11 tomlow ~@11 tomlow ~@10 tomlow]
    [~@12 tomlow ~@11 tomlow ~@11 tomlow ~@10 tomlow]
    [~ tommid tomlow tommid tomlow tommid tomlow tommid]
    [tomlow tommid tomlow tommid tomlow tommid ~ ~]
  >`,
  W3: `<
    [tomlow ~@11 tomlow ~@11 tomlow ~@11 tomlow ~@10 tomlow]
    [~ tomlow tomlow tomlow]
    [tomlow ~@5 tommid ~@5 tomlow ~@5 tommid ~@5 tomlow ~@5 tommid ~@5 tomlow ~@5 tommid ~@4 tomlow]
    [~ tommid tomlow tommid tomlow tommid ~ ~]
  >`,
  A2: `<
    [~@12 [powerkick,halfhat] ~@2 powerkick ~@5 powerkick ~@2 halfhat ~@11 halfhat ~@2 powerkick ~@5 powerkick ~ crash2]
    [~ powerkick powerkick ~ [halfhat,powerkick] powerkick ~ powerkick halfhat ~ powerkick powerkick halfhat powerkick powerkick ~]
    [crash2 ~@5 powersnare ~@5 [powerkick,halfhat] ~@2 powerkick ~@2 powersnare ~@2 powerkick ~@2 halfhat ~@5 powersnare ~@5 halfhat ~@5 [powersnare,powerkick] ~@2 powerkick ~ crash2]
    [~ powerkick powerkick ~ [halfhat,powerkick] ~@2 powerkick halfhat powerkick powerkick ~ [powerkick,halfhat] powerkick ~ powerkick]
  >`,
  H2: `<
    [crash2 ~@5 powersnare ~@5 [powerkick,halfhat] ~@2 powerkick ~@2 powersnare ~@2 powerkick ~@2 halfhat ~@5 powersnare ~@5 halfhat ~@2 powerkick ~@2 powersnare ~@2 powerkick ~ crash2]
    [~@3 powerkick ~@2 [powerkick,powersnare] ~@5 [halfhat,powerkick] ~@2 powerkick ~@2 powersnare ~@2 powerkick ~@2 halfhat ~@5 [powersnare,powerkick] ~@2 powerkick ~@2 halfhat ~@2 powerkick ~@2 [powerkick,powersnare] ~@4 crash2]
    [~@2 powersnare ~ [halfhat,powerkick] powerkick powersnare powerkick halfhat ~ powersnare ~ halfhat ~ [powersnare,powerkick] powerkick]
    [crash2 ~@2 powerkick ~@2 [powersnare,powerkick] ~@5 [halfhat,powerkick] ~@5 powersnare ~@2 powerkick ~@2 halfhat ~@2 powerkick ~@2 [powerkick,powersnare] ~@5 [halfhat,powerkick] ~@2 powerkick ~@2 powersnare ~@2 powerkick ~ ridebell]
  >`,
  F: `<
    [~ powerkick powerkick powerkick ridebell ~ powerkick powerkick ridebell ~ powerkick powerkick ridebell ~ powerkick ~]
    [ridebell ~@5 powerkick ~@2 powerkick ~@2 ridebell ~@2 powerkick ~@5 powerkick ~@2 ridebell ~@2 powerkick ~@2 powerkick ~@2 powerkick ~@2 ridebell ~@5 powerkick ~@2 powerkick ~ ridebell]
    [~@3 powerkick ~@2 powerkick ~@5 ridebell ~@2 powerkick ~@2 powerkick ~@2 powerkick ~@2 ridebell ~@5 powerkick ~@5 ridebell ~@2 powerkick ~@2 powerkick ~@2 powerkick ~ ridebell]
    [~ powerkick ~ powerkick ridebell ~ powerkick powerkick ridebell powerkick powerkick ~ ridebell ~@2 powerkick]
  >`,
  X: `<
    [~@12 [powerkick,halfhat] ~@2 powerkick ~@5 powerkick ~@2 halfhat ~@11 halfhat ~@2 powerkick ~@5 powerkick ~ crash2]
    [~@3 powerkick ~@2 powerkick ~@5 [halfhat,powerkick] ~@2 powerkick ~@8 halfhat ~@2 powerkick ~@2 powerkick ~@2 powerkick ~@2 halfhat ~@2 powerkick ~@5 powerkick ~ crash2]
    [~@6 powersnare ~@5 [powerkick,halfhat] ~@2 powerkick ~@2 powersnare ~@2 powerkick ~@2 halfhat ~@5 powersnare ~@5 [halfhat,powerkick] ~@2 powerkick ~@2 powersnare ~@2 powerkick ~ crash2]
    [~ powerkick ~@2 halfhat powerkick ~ powerkick halfhat powerkick powerkick ~ [halfhat,powerkick] powerkick ~@2]
  >`,
})).gain(level({menu: 0, drive: 0, final: 0.841}, {C: 0.4, F: 0.45, G: 0.8, R: 0.45, S: 0.85})).fmap(byDrum({crash2: 0.16, halfhat: 0.16, powerkick: 1, powersnare: 0.87, ridebell: 0.19, tomlow: 0.54, tommid: 0.53})).velocity("[1 1 1 0.75 1 1 1 1 1 1 1 1 1 1 1 1]").pan(0.58).postgain(1)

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

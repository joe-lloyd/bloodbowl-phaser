setcpm(168 / 4)
samples('./audio/strudel.json')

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
})).s("pulse").pw(0.27).clip(.9).attack(.002).decay(.6).sustain(.3).release(.02).delay(0.15).delaytime(DOTTED_EIGHTH).delayfeedback(.33).gain(level({menu: 0.079, drive: 0.077, final: 0.086}, {A: 1.85, C: 1.85, D: 0.45, D2: 0.65, F: 1.85, H: 1.4, I: 1.85, V: 1.4, X: 1.85})).pan(0.43).postgain(1)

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
})).s("pulse").pw(0.27).clip(.9).attack(.002).decay(.6).sustain(.3).release(.02).delay(0.15).delaytime(DOTTED_EIGHTH).delayfeedback(.33).gain(level({menu: 0.047, drive: 0.046, final: 0.051}, {H: 0.75, T: 0.55, V: 0.75})).pan(0.74).postgain(1)

chipLow: note(part({
  C: "<[d4 f4 a4 ~] [f4 d4 c4 e4] [f4 ~ d4 a3] [d4 e4 e4 db4]>",
  F: 'C',
  X: 'C',
})).s("pulse").pw(0.27).clip(.9).attack(.002).decay(.6).sustain(.3).release(.02).delay(0.15).delaytime(DOTTED_EIGHTH).delayfeedback(.33).gain(level({menu: 0.068, drive: 0.066, final: 0.073})).pan(0.66).postgain(1)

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
})).s("pulse").pw(0.27).clip(.9).attack(.002).decay(.6).sustain(.3).release(.02).delay(0.15).delaytime(DOTTED_EIGHTH).delayfeedback(.33).gain(level({menu: 0.035, drive: 0.034, final: 0.038})).postgain(1)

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
})).s("sine").fm(2.4).fmh(2.003).fmdecay(.12).fmsustain(.2).vib(6.4).vibmod(.29).attack(.004).release(.03).hpf(185).lpf(6800).pdecay(.03).delay(0.25).delaytime(DOTTED_EIGHTH).delayfeedback(.33).penv(part({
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
})).gain(level({menu: 0.069, drive: 0.135, final: 0.162}, {A: 0.8, B: 0.8, V: 0.8, W: 0.8})).postgain(1)

scream: note(part({
  B: "<~ [~ ~ ~ ~ ~ g6 f6 ~] ~ [e7 ~ ~ c7 ~ ~ g6 ~]>",
  C: "<[d7 ~ ~ g7 ~ ~ ~ ~] [~ ~ ~ e7] [f7 ~ ~ e7 ~ c7 a6 ~] [~ ~ ~ f7 ~ ~ db7 ~]>",
  H: "<[d7 ~ ~ g7 ~ ~ ~ ~] [~ ~ ~ e7] [f7 ~ ~ e7 ~ c7 ~ ~] [d7 ~ ~ f7 ~ ~ db7 ~]>",
  T: "<[~ ~ ~ a6 ~ e7 ~ ~] [~ ~ ~ f7 ~ c8 ~ ~] [~ ~ ~ c7 ~ g7 ~ ~] [~ ~ ~ g7 ~ d8 ~ ~]>",
  F: 'H',
})).s("sine").fm(2.4).fmh(2.003).fmdecay(.12).fmsustain(.2).vib(6.4).vibmod(.29).attack(.004).release(.03).hpf(185).lpf(6800).penv(-7).pdecay(.03).delay(0.15).delaytime(DOTTED_EIGHTH).delayfeedback(.33).gain(level({menu: 0, drive: 0, final: 0.086})).pan(0.71).postgain(1)

violin: note(part({
  I: "<~ [c5@2 bb4@2 a4 g4 f4@2] ~ [e5@3 c5 a4@2 g4 a4]>",
  A: "<~ [~ ~ ~ ~ a4 g4 f4@2] ~ [~ ~ ~ ~ a4@2 g4 a4]>",
  V: "<[a4@2 d5 e5 f5@2 e5 d5] [c5@2 bb4@2 a4 g4 f4@2] [f4 a4@2 c5 d5@2 f5 g5] [e5@3 c5 a4@2 g4 a4]>",
  B: "<[d5@3 c5 bb4@2 a4 g4] [bb4 c5 db5 f5 bb5@4] [d5@2 c5 a4 g4@2 f4@2] [b4@2 c5 b4 a4@4]>",
  C: "<~ [f5 e5 d5@2 c5@2 e5@2] ~ [d5@2 e5 f5 e5@2 db5@2]>",
  H: "<[d5@2 f5 g5 a5@3 g5] [f5 e5 d5@2 c5@2 e5@2] [f5@3 e5 d5 c5 a4 c5] [d5@2 e5 f5 e5@2 db5@2]>",
  T: "<[a4@3 g4 f4@2 e4 d4] [bb4 c5 db5 f5 bb5@4] [f5@2 eb5 c5 bb4@2 ab4@2] [d5@2 eb5 d5 c5@4]>",
  G: 'B',
  W: "<[d5@3 c5 bb4@2 a4 g4] [bb4 c5 db5 f5 bb5@4] [d5@2 c5 a4 g4@2 f4@2] ~>",
  D: "<[a4 f5] [c5 ~ ~ f4, ~ bb4 ~ ~] [~ a4@2 ~ d5@2 ~ ~] [e5 a4]>",
  F: "<[~ ~ ~ ~ a5@3 g5] [~ ~ c5 e5] [~ ~ ~ ~ d5 c5 a4 c5] [~ ~ e5 db5]>",
  X: 'F',
})).s("gm_violin:3").delay(0.15).delaytime(DOTTED_EIGHTH).delayfeedback(.33).gain(level({menu: 0.206, drive: 0.213, final: 0.23}, {A: 0.6, C: 0.6, D: 0.25, F: 0.6, H: 0.45, I: 0.6, W: 0.6, X: 0.6})).pan(0.59).postgain(1)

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
})).s("cleangtr").delay(0.25).delaytime(DOTTED_EIGHTH).delayfeedback(.33).gain(level({menu: 0.074, drive: 0.071, final: 0.068}, {G: 2.75, I: 2.75, W: 2.75})).velocity("[1.2 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1]").postgain(1)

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
})).s("triangle").lpf(1800).attack(.13).release(.31).gain(level({menu: 0.012, drive: 0.012, final: 0.011})).pan(0.61).postgain(1)

pizzicato: note(part({
  C2: "<[d4 ~ f4 g4 a4 ~ ~ g4] [f4 e4 d4 ~ c4 ~ e4 ~] [f4 ~ ~ e4 d4 c4 a3 c4] [d4 ~ e4 f4 e4 ~ db4 ~]>",
  F: 'C2',
})).s("gm_pizzicato_strings:2").delay(0.25).delaytime(DOTTED_EIGHTH).delayfeedback(.33).gain(level({menu: 0.072, drive: 0.07, final: 0.066}, {F: 0.85})).pan(0.69).postgain(1)

rhodes: note(part({
  D2: "<[a3 ~ d4 e4 f4 ~ e4 d4] [c4 ~ bb3 ~ a3 g3 f3 ~] [f3 a3 ~ c4 d4 ~ f4 g4] [e4 ~ ~ c4 a3 ~ g3 a3]>",
  C2: "<[d5 ~ f5 g5 a5 ~ ~ g5] [f5 e5 d5 ~ c5 ~ e5 ~] [f5 ~ ~ e5 d5 c5 a4 c5] [d5 ~ e5 f5 e5 ~ db5 ~]>",
  F: 'C2',
})).s("gm_epiano1:1").delay(0.25).delaytime(DOTTED_EIGHTH).delayfeedback(.33).gain(level({menu: 0.038, drive: 0.037, final: 0.035}, {C2: 1.65, F: 1.4})).pan(0.42).postgain(1)

flute: note(part({
  F: `<
    [d5@2 ~ g5 ~ ~ ~ g5, ~ f5 a5@2]
    [f5 d5 ~ e5, ~ e5 ~ ~ c5@2 ~ ~]
    [f5@2 d5 a4, ~ ~ ~ e5 ~ c5 ~ c5]
    [d5@2 ~ f5 ~ ~ db5@2, ~ e5 e5 ~]
  >`,
})).s("gm_flute:2").delay(0.25).delaytime(DOTTED_EIGHTH).delayfeedback(.33).gain(level({menu: 0.045, drive: 0.043, final: 0.041})).pan(0.69).postgain(1)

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
})).s("bassvi_palm").withHap(mute(1.67)).gain(level({menu: 0.348, drive: 0.711, final: 0.805}, {G: 0.2, T: 1.1})).velocity("[1.15 1 1 1]*4").layer((x) => x.n(irand(3)).pan(.05), (x) => x.n(irand(3).add(1).mod(3)).pan(.95).nudge(.003)).postgain(1)

ring: note(part({
  C: "<bb1 [~ c2] d1 [~ f1]>",
  G: "<g1 bb1 d1 a1>",
  W: "<g1 bb1 ~ a1>",
  D: "<d1 ~!3>",
  D2: "~",
  F: 'C',
  X: 'C',
})).s("bassvi_ring").withHap(mute(7)).gain(level({menu: 0.209, drive: 0.699, final: 0.832}, {D: 0.6, G: 0.25})).layer((x) => x.n(irand(3)).pan(.05), (x) => x.n(irand(3).add(1).mod(3)).pan(.95).nudge(.003)).postgain(1)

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
})).s("bassvi_palm").clip(1).release(.021).gain(level({menu: 0, drive: 0.029, final: 0.487}, {A: 1.3, C: 1.3, D: 0.8, I: 1.3, V: 1.3})).velocity("[1 1 1 1 1 1.15 1 1 1 1 1 1.15 1 1 1 1]").layer((x) => x.n(irand(3)).pan(.05), (x) => x.n(irand(3).add(1).mod(3)).pan(.95).nudge(.003)).postgain(1)

chug: note(part({
  D: "<[d1@2 ~ d1 ~@6 d1@2 ~@4]!3 [d1@2 ~ d1 ~@6 d1@2 d1 ~@3]>",
  D2: "<[d1@2 ~ d1 ~@6 d1@2 ~@4]!3 [d1@2 ~ d1 ~@6 d1 ~@5]>",
})).s("chug").clip(1).release(.024).gain(level({menu: 0.59, drive: 1.08, final: 1.59})).layer((x) => x.n(irand(3)).pan(.05), (x) => x.n(irand(3).add(1).mod(3)).pan(.95).nudge(.003)).postgain(1)

chugHold: note(part({
  D: "<[~ ~ d1@2 ~ ~ ~ d1] [~@4 d1@3 ~@6 eb1@3] [~ ~ d1@2 ~ ~ ~ d1] [~ ~ d1@2 ~ ~ ~ eb1]>",
  D2: "<[~ ~ d1@2 ~ ~ ~ d1] [~@4 d1@3 ~@6 eb1@3] [~ ~ d1@2 ~ ~ ~ d1] [~ d1 ~ d1]>",
})).s("chughold").clip(1).release(.034).gain(level({menu: 0.606, drive: 1.13, final: 1.68})).layer((x) => x.n(irand(3)).pan(.05), (x) => x.n(irand(3).add(1).mod(3)).pan(.95).nudge(.003)).postgain(1)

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
})).s("synthbass").clip(1).release(.025).lpf(1300).gain(level({menu: 0.112, drive: 0.162, final: 0.164}, {D: 1.35, G: 0.3, T: 1.1})).velocity("[1.15 1 1 1]*4").postgain(1)

drums: s(part({
  I: `<
    [powerkick ~ ~ powerkick [powersnare,powerkick] ~ ~ ~]
    [powerkick ~ ~ powerkick [powerkick,powersnare] ~ ~ ~]
    [powerkick ~@5 powerkick ~ [powersnare,powerkick] ~@4 powerkick ~@2]
    [powerkick ~@2 powerkick ~@2 powerkick powerkick powersnare powerkick ~ powerkick powersnare tomhi [powerkick,tommid] [powerkick,tomlow]]
  >`,
  A: `<
    [powerkick powerkick powerkick powerkick [powerkick,powersnare] ~ powerkick ~ powerkick powerkick powerkick powerkick powersnare ~ powerkick ~]
    [powerkick powerkick ~@2 [powerkick,powersnare] ~@2 powerkick powerkick ~ powerkick ~ powersnare powerkick ~ powerkick]
    [powerkick powerkick powerkick powerkick [powersnare,powerkick] ~@2 powerkick powerkick powerkick powerkick powerkick powersnare powerkick ~@2]
    [powerkick ~@2 powerkick powersnare ~ powerkick powerkick ~ powerkick ~ powerkick powersnare tomhi [tommid,powerkick] [tomlow,powerkick]]
  >`,
  V: `<
    [powerkick powerkick powerkick powerkick [powerkick,powersnare] ~ powerkick ~ powerkick powerkick powerkick powerkick powersnare ~ powerkick ~]
    [powerkick powerkick ~@2 [powerkick,powersnare] ~@2 powerkick powerkick ~ powerkick ~ powersnare powerkick ~ powerkick]
    [powerkick powerkick powerkick powerkick [powerkick,powersnare] ~@2 powerkick powerkick powerkick powerkick powerkick powersnare powerkick ~@2]
    [powerkick ~@2 powerkick powersnare ~ powerkick powerkick ~ powerkick ~ powerkick powersnare tomhi [tommid,powerkick] [powerkick,tomlow]]
  >`,
  B: `<
    [powerkick powerkick powerkick powerkick [powerkick,powersnare] powerkick powerkick powerkick powerkick powerkick powerkick powerkick [powerkick,powersnare] powerkick powerkick powerkick]
    [powerkick [powerkick,powersnare] powerkick [powersnare,powerkick] powerkick [powerkick,powersnare] powerkick [powersnare,powerkick] powerkick [powersnare,powerkick] powerkick [powerkick,powersnare] powerkick [powersnare,powerkick] powerkick [powersnare,powerkick]]
    [powerkick powerkick powerkick powerkick [powerkick,powersnare] powerkick powerkick powerkick powerkick powerkick powerkick powerkick [powerkick,powersnare] powerkick powerkick powerkick]
    [powerkick [powersnare,powerkick] powerkick [powersnare,powerkick] powerkick [powerkick,powersnare] powerkick [powersnare,powerkick] powerkick [powersnare,powerkick] powerkick [powersnare,powerkick] [powerkick,powersnare] [powerkick,tomhi,powersnare] [tommid,powerkick] [powersnare,powerkick,tomlow]]
  >`,
  C: `<
    [powerkick powerkick powerkick powerkick powersnare ~ powerkick ~ powerkick powerkick powerkick powerkick [powerkick,powersnare] ~ powerkick ~]
    [powerkick ~@2 powerkick powersnare ~ powerkick powerkick powerkick ~@3 [powerkick,powersnare] ~ powerkick ~]
    [powerkick powerkick powerkick powerkick powersnare ~ powerkick ~ powerkick powerkick powerkick powerkick powersnare ~ powerkick ~]
    [powerkick ~ powerkick powerkick [powerkick,powersnare] ~ powerkick ~ powerkick ~@2 powerkick powersnare tomhi [powerkick,tommid] [tomlow,powerkick]]
  >`,
  H: `<
    [powerkick powerkick powerkick powerkick [powerkick,powersnare] ~ powerkick ~ powerkick powerkick powerkick powerkick powersnare ~ powerkick ~]
    [powerkick powerkick ~@2 [powerkick,powersnare] ~@2 powerkick powerkick ~ powerkick ~ powersnare powerkick ~ powerkick]
    [powerkick powerkick powerkick powerkick [powerkick,powersnare] ~@2 powerkick powerkick powerkick powerkick powerkick powersnare powerkick ~@2]
    [powerkick ~@2 powerkick powersnare ~ powerkick powerkick ~ powerkick ~ powerkick powersnare tomhi [tommid,powerkick] [tomlow,powerkick]]
  >`,
  T: `<
    [powerkick [powersnare,powerkick] powerkick [powersnare,powerkick] powerkick [powerkick,powersnare] powerkick [powerkick,powersnare] powerkick [powerkick,powersnare] powerkick [powerkick,powersnare] powerkick [powersnare,powerkick] powerkick [powersnare,powerkick]]
    [powerkick [powersnare,powerkick] powerkick [powerkick,powersnare] powerkick [powersnare,powerkick] powerkick [powerkick,powersnare] powerkick [powersnare,powerkick] powerkick [powersnare,powerkick] powerkick [powerkick,powersnare] powerkick [powerkick,powersnare]]
    [powerkick [powerkick,powersnare] powerkick [powersnare,powerkick] powerkick [powersnare,powerkick] powerkick [powerkick,powersnare] powerkick [powersnare,powerkick] powerkick [powersnare,powerkick] powerkick [powersnare,powerkick] powerkick [powersnare,powerkick]]
    [powerkick [powerkick,powersnare] powerkick [powersnare,powerkick] powerkick [powersnare,powerkick] powerkick [powersnare,powerkick] powerkick [powersnare,powerkick] powerkick [powerkick,powersnare] [powerkick,powersnare] [powerkick,tomhi,powersnare] [tommid,powerkick] [powersnare,tomlow,powerkick]]
  >`,
  G: "<~!3 [powerkick ~@7 [powersnare,powerkick] ~@3 powersnare tomhi tommid tomlow]>",
  A2: `<
    [powerkick powerkick powerkick powerkick [powersnare,powerkick] ~ powerkick ~ powerkick powerkick powerkick powerkick powersnare ~ powerkick ~]
    [powerkick powerkick ~@2 [powersnare,powerkick] ~@2 powerkick powerkick ~ powerkick ~ powersnare powerkick ~ powerkick]
    [powerkick powerkick powerkick powerkick [powerkick,powersnare] ~@2 powerkick powerkick powerkick powerkick powerkick powersnare powerkick ~@2]
    [powerkick ~@2 powerkick powersnare ~ powerkick powerkick ~ powerkick ~ powerkick powersnare tomhi [powerkick,tommid] [tomlow,powerkick]]
  >`,
  W: `<
    [powerkick ~ ~ powerkick powersnare powerkick ~ ~]
    [powerkick ~@2 powerkick ~@2 powerkick ~ [powerkick,powersnare] ~@2 powerkick ~@2 powerkick ~]
    [[powersnare,powerkick] [powersnare,powerkick] powersnare powersnare [powersnare,powerkick] [powerkick,powersnare] powersnare powersnare [powerkick,powersnare] [powersnare,powerkick] powersnare [powersnare,powerkick] [powersnare,powerkick] powersnare [powerkick,powersnare] [powerkick,powersnare]]
    powerkick
  >`,
  D: `<
    [powerkick ~@2 powerkick powerkick ~@3 [snare,powersnare] ~ powerkick ~@3 powerkick ~]
    [powerkick ~@2 powerkick powerkick ~ snare ~ [snare,powersnare] ~ powerkick ~@2 powerkick ~@2]
    [powerkick ~@2 powerkick powerkick ~@3 [snare,powersnare] ~ powerkick ~@3 powerkick ~]
    [powerkick ~@2 powerkick powerkick ~@3 [snare,powersnare] ~ powerkick ~ powerkick ~ powerkick snare]
  >`,
  D2: `<
    [powerkick ~@2 powerkick powerkick ~@3 [snare,powersnare] ~ powerkick ~@3 powerkick ~]
    [powerkick ~@2 powerkick powerkick ~ snare ~ [snare,powersnare] ~ powerkick ~@2 powerkick ~@2]
    [powerkick ~@2 powerkick powerkick ~@3 [snare,powersnare] ~ powerkick ~@3 powerkick ~]
    [powerkick ~@2 powerkick powerkick ~@3 [snare,powersnare] ~ powerkick ~ powerkick ~ tommid snare]
  >`,
  C2: `<
    [powerkick powerkick powerkick powerkick powersnare ~ powerkick ~ powerkick powerkick powerkick powerkick [powersnare,powerkick] ~ powerkick ~]
    [powerkick ~@2 powerkick powersnare ~ powerkick powerkick powerkick ~@3 [powerkick,powersnare] ~ powerkick ~]
    [powerkick powerkick powerkick powerkick powersnare ~ powerkick ~ powerkick powerkick powerkick powerkick powersnare ~ powerkick ~]
    [powerkick ~ powerkick powerkick [powersnare,powerkick] ~ powerkick ~ powerkick ~@2 powerkick powersnare tomhi [powerkick,tommid] [tomlow,powerkick]]
  >`,
  B2: `<
    [powerkick powerkick powerkick powerkick [powerkick,powersnare] powerkick powerkick powerkick powerkick powerkick powerkick powerkick [powerkick,powersnare] powerkick powerkick powerkick]
    [powerkick [powerkick,powersnare] powerkick [powersnare,powerkick] powerkick [powerkick,powersnare] powerkick [powerkick,powersnare] powerkick [powersnare,powerkick] powerkick [powersnare,powerkick] powerkick [powerkick,powersnare] powerkick [powerkick,powersnare]]
    [powerkick powerkick powerkick powerkick [powerkick,powersnare] powerkick powerkick powerkick powerkick powerkick powerkick powerkick [powersnare,powerkick] powerkick powerkick powerkick]
    [powerkick [powerkick,powersnare] powerkick [powersnare,powerkick] powerkick [powersnare,powerkick] powerkick [powerkick,powersnare] powerkick [powersnare,powerkick] powerkick [powerkick,powersnare] [powerkick,powersnare] [powerkick,powersnare,tomhi] [tommid,powerkick] [powerkick,tomlow,powersnare]]
  >`,
  F: `<
    [powerkick powerkick powerkick powerkick [powerkick,powersnare] powerkick powerkick powerkick powerkick powerkick powerkick powerkick [powersnare,powerkick] powerkick powerkick powerkick]
    [powerkick powerkick powerkick powerkick [powersnare,powerkick] powerkick powerkick powerkick powerkick powerkick powerkick powerkick [powerkick,powersnare] powerkick powerkick powerkick]
    [powerkick powerkick powerkick powerkick [powerkick,powersnare] powerkick powerkick powerkick powerkick powerkick powerkick powerkick [powerkick,powersnare] powerkick powerkick powerkick]
    [powerkick powerkick powerkick powerkick [powerkick,powersnare] powerkick powerkick powerkick powerkick powerkick powerkick powerkick [powersnare,powerkick] [powerkick,tomhi] [tommid,powerkick] [tomlow,powerkick]]
  >`,
  X: `<
    [powerkick powerkick powerkick powerkick powersnare ~ powerkick ~ powerkick powerkick powerkick powerkick [powersnare,powerkick] ~ powerkick ~]
    [powerkick ~@2 powerkick powersnare ~ powerkick powerkick powerkick ~@3 [powerkick,powersnare] ~ powerkick ~]
    [powerkick powerkick powerkick powerkick powersnare ~ powerkick ~ powerkick powerkick powerkick powerkick powersnare ~ powerkick ~]
    [powerkick ~ powerkick powerkick [powersnare,powerkick] ~ powerkick ~ powerkick ~@2 powerkick powersnare tomhi [powerkick,tommid] [powerkick,tomlow]]
  >`,
})).gain(level({menu: 0.121, drive: 0.567, final: 0.623}, {D: 1.3})).fmap(byDrum({powerkick: 1, powersnare: 1.12, snare: 0.39, tomhi: 0.62, tomlow: 0.88, tommid: 0.75})).velocity("[1.25 1 1 1 1.1 0.9 1 1 1.2 1 1 1 1.1 1 1 1]").postgain(1)

cymbals: s(part({
  I: `<
    [[hat,crash] hat hat halfhat hat hat hat halfhat]
    [hat hat hat halfhat hat hat hat halfhat]!2
    [hat hat hat halfhat hat hat hat [crash2,halfhat]]
  >`,
  A: `<
    [[ride,crash] ride ride halfhat ride ride ride halfhat]
    [ride ride ride halfhat ride ride ride halfhat]!2
    [ride ride ride halfhat ride ride ride [crash2,halfhat]]
  >`,
  V: 'I',
  B: 'A',
  C: `<
    [[ride,crash] ride ride halfhat ride ride ride halfhat]
    [ride ride ride halfhat ride ride ride halfhat]!2
    [ride ride ride halfhat ride ride ride [halfhat,crash2]]
  >`,
  H: `<
    [[crash,ride] ride ride halfhat ride ride ride halfhat]
    [ride ride ride halfhat ride ride ride halfhat]!2
    [ride ride ride halfhat ride ride ride [crash2,halfhat]]
  >`,
  T: 'A',
  G: "<ridebell!3 [ride ride ride halfhat ride ride ride [halfhat,crash2]]>",
  A2: `<
    [[crash,ride] ride ride halfhat ride ride ride halfhat]
    [ride ride ride halfhat ride ride ride halfhat]!2
    [ride ride ride halfhat ride ride ride [halfhat,crash2]]
  >`,
  W: `<
    [[crash,hat] hat hat halfhat hat hat hat halfhat]
    [hat hat hat halfhat hat hat hat halfhat]
    ~
    [~ ~ ~ ridebell]
  >`,
  D: "<[[china,ride] ride halfhat ride] [ride ride halfhat ride]!3>",
  C2: `<
    [~ ride ride halfhat ride ride ride halfhat]
    [ride ride ride halfhat ride ride ride halfhat]!2
    [ride ride ride halfhat ride ride ride [crash2,halfhat]]
  >`,
  F: 'H',
  X: 'A2',
})).gain(level({menu: 0, drive: 0.072, final: 0.082}, {D: 1.1})).fmap(byDrum({china: 1.96, crash: 1.35, crash2: 0.97, halfhat: 0.66, hat: 1, ride: 1, ridebell: 1.63})).velocity("[1.1 1 0.7 1 1.1 1 1.1 1 1.15 1 0.7 1 1.1 1 1 1]").pan(0.31).postgain(1)

blast: s(part({
  I: `<
    [crash2 halfhat halfhat halfhat]!2
    [crash2 powerkick powerkick powerkick [halfhat,powerkick] powerkick ~ powerkick halfhat powerkick powerkick powerkick [halfhat,powerkick] ~ powerkick powerkick]
    [crash2 powerkick powerkick ~ [powerkick,halfhat] powerkick ~@2 [halfhat,powerkick] ~ powerkick ~ [halfhat,powerkick] powerkick ~@2]
  >`,
  A: `<
    [crash2 ~@3 halfhat powerkick ~ powerkick halfhat ~@3 [powerkick,halfhat] powerkick ~ powerkick]
    [crash2 ~ powerkick powerkick halfhat powerkick powerkick ~ halfhat powerkick ~ powerkick [powerkick,halfhat] ~ powerkick ~]
    [crash2 ~ powersnare ~ halfhat powerkick [powerkick,powersnare] ~ halfhat ~ powersnare ~ [powerkick,halfhat] ~ [powersnare,powerkick] powerkick]
    [crash2 powerkick powerkick ~ [halfhat,powerkick] powerkick ~@2 [powerkick,halfhat] ~ powerkick ~ [powerkick,halfhat] powerkick ~@2]
  >`,
  V: `<
    [crash2 ~@3 halfhat powerkick ~ powerkick halfhat ~@3 [halfhat,powerkick] powerkick ~ powerkick]
    [crash2 ~ powerkick powerkick halfhat powerkick powerkick ~ halfhat powerkick ~ powerkick [halfhat,powerkick] ~ powerkick ~]
    [crash2 ~ powersnare ~ halfhat powerkick [powerkick,powersnare] ~ halfhat ~ powersnare ~ [powerkick,halfhat] ~ [powersnare,powerkick] powerkick]
    [crash2 powerkick powerkick ~ [halfhat,powerkick] powerkick ~@2 [powerkick,halfhat] ~ powerkick ~ [powerkick,halfhat] powerkick ~@2]
  >`,
  B: "crash2 halfhat halfhat halfhat",
  C: `<
    [crash2 ~@3 [halfhat,powerkick] powerkick ~ powerkick halfhat ~@3 halfhat powerkick ~ powerkick]
    [crash2 powerkick powerkick ~ [halfhat,powerkick] powerkick ~@2 halfhat powerkick powerkick powerkick halfhat powerkick ~ powerkick]
    [crash2 ~ powersnare ~ [powerkick,halfhat] powerkick powersnare powerkick halfhat ~ powersnare ~ [halfhat,powerkick] powerkick powersnare powerkick]
    [crash2 powerkick ~@2 halfhat powerkick ~ powerkick halfhat powerkick powerkick ~ [halfhat,powerkick] powerkick ~@2]
  >`,
  H: `<
    [crash2 ~ powersnare ~ halfhat powerkick powersnare powerkick halfhat ~ powersnare ~ [halfhat,powerkick] powerkick powersnare powerkick]
    [crash2 ~ [powerkick,powersnare] powerkick halfhat powerkick [powerkick,powersnare] ~ halfhat powerkick powersnare powerkick [powerkick,halfhat] ~ [powersnare,powerkick] ~]
    [crash2 ~ powersnare ~ halfhat powerkick [powersnare,powerkick] ~ halfhat ~ powersnare ~ [powerkick,halfhat] ~ [powersnare,powerkick] powerkick]
    [crash2 powerkick [powersnare,powerkick] ~ [powerkick,halfhat] powerkick powersnare ~ [powerkick,halfhat] ~ [powerkick,powersnare] ~ [powerkick,halfhat] powerkick powersnare ~]
  >`,
  T: 'B',
  A2: `<
    [crash2 ~@3 halfhat powerkick ~ powerkick halfhat ~@3 [powerkick,halfhat] powerkick ~ powerkick]
    [crash2 ~ powerkick powerkick halfhat powerkick powerkick ~ halfhat powerkick ~ powerkick [halfhat,powerkick] ~ powerkick ~]
    [crash2 ~ powersnare ~ halfhat powerkick [powersnare,powerkick] ~ halfhat ~ powersnare ~ [powerkick,halfhat] ~ [powersnare,powerkick] powerkick]
    [crash2 powerkick powerkick ~ [powerkick,halfhat] powerkick ~@2 [powerkick,halfhat] ~ powerkick ~ [halfhat,powerkick] powerkick ~@2]
  >`,
  W: `<
    [crash2 powerkick powerkick powerkick [powerkick,halfhat] powerkick ~ powerkick [halfhat,powerkick] powerkick ~ powerkick [halfhat,powerkick] powerkick powerkick powerkick]
    [crash2 powerkick powerkick ~ [powerkick,halfhat] powerkick ~ powerkick halfhat powerkick powerkick ~ [halfhat,powerkick] powerkick ~ powerkick]
    ~!2
  >`,
  D: "~ hat ~ hat tomlow hat ~ hat",
  C2: `<
    [~@4 [powerkick,halfhat] powerkick ~ powerkick halfhat ~@3 halfhat powerkick ~ powerkick]
    [crash2 powerkick powerkick ~ [powerkick,halfhat] powerkick ~@2 halfhat powerkick powerkick powerkick halfhat powerkick ~ powerkick]
    [crash2 ~ powersnare ~ [powerkick,halfhat] powerkick powersnare powerkick halfhat ~ powersnare ~ [powerkick,halfhat] powerkick powersnare powerkick]
    [crash2 powerkick ~@2 halfhat powerkick ~ powerkick halfhat powerkick powerkick ~ [halfhat,powerkick] powerkick ~@2]
  >`,
  F: "crash2 powersnare halfhat powersnare halfhat powersnare halfhat powersnare",
  X: `<
    [crash2 ~@3 [powerkick,halfhat] powerkick ~ powerkick halfhat ~@3 halfhat powerkick ~ powerkick]
    [crash2 powerkick powerkick ~ [halfhat,powerkick] powerkick ~@2 halfhat powerkick powerkick powerkick halfhat powerkick ~ powerkick]
    [crash2 ~ powersnare ~ [powerkick,halfhat] powerkick powersnare powerkick halfhat ~ powersnare ~ [halfhat,powerkick] powerkick powersnare powerkick]
    [crash2 powerkick ~@2 halfhat powerkick ~ powerkick halfhat powerkick powerkick ~ [powerkick,halfhat] powerkick ~@2]
  >`,
})).gain(level({menu: 0, drive: 0, final: 0.801})).fmap(byDrum({crash2: 0.15, halfhat: 0.15, hat: 0.12, powerkick: 1, powersnare: 0.85, tomlow: 0.53})).pan(0.61).postgain(1)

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
})).gain(level({menu: 0.057, drive: 0.141, final: 0.181})).fmap(byDrum({subdrop: 1.98, swell168: 1})).pan(0.43).postgain(1)

screamFx: s(part({
  W: "<~!3 [~ ~ ~ chirp168]>",
})).gain(level({menu: 0, drive: 0, final: 0.047})).fmap(byDrum({chirp168: 1})).pan(0.55).postgain(1)

setcpm(150 / 4)
samples('./audio/strudel.json')

const BPM = 150
const DOTTED_EIGHTH = 45 / BPM
const PLAY_LAYER = 'song'
const FORM = ['I', 'I2', 'V', 'V2', 'C', 'C2', 'H', 'H2', 'B', 'B2', 'F', 'F2']
const LAYER_OF = {B: 'final', C: 'drive', F: 'final', H: 'final', I: 'menu', V: 'drive'}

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
  I: "<[e4@2 c#4 e4@2 f#4 a4@2] [g#4@2 ~ e4 b3@2 c#4@2] [c#4@2 a3 c#4@2 e4 c#4@2] [g#3 b3 c#4 ~]>",
  I2: "<[e4@2 c#4 e4@2 f#4 a4@2] [b4@2 g#4 e4@2 f#4@2 ~] [a4 g#4 f#4 ~] [~ ~ e4 b3 c#4@2 ~ ~]>",
  V: `<
    [a3 e4 c#4 g#4 e4 c#4 a3 e4]
    [g#3 c#4 b3 e4 c#4 b3 g#3 c#4]
    [a3 e4 c#4 f#4 e4 c#4 a3 e4]
    [g#3 d4 b3 e4 d4 b3 g#3 d4]
  >`,
  V2: `<
    [f#3 c#4 a3 d4 c#4 a3 f#3 c#4]
    [a3 e4 c#4 g#4 e4 c#4 a3 e4]
    [g#3 c#4 b3 e4 c#4 b3 g#3 c#4]
    [g#3 c#4 c4 f4 c#4 c4 g#3 c#4]
  >`,
  C: `<
    [a3 e4 c#4 f#4 e4 c#4 a3 e4]
    [g#3 d4 b3 e4 d4 b3 g#3 d4]
    [g#3 c#4 b3 e4 c#4 b3 g#3 c#4]
    [a3 e4 c#4 g#4 e4 c#4 a3 e4]
  >`,
  C2: `<
    [g#3 c#4 b3 e4 c#4 b3 g#3 c#4]
    [a3 e4 c#4 f#4 e4 c#4 a3 e4]
    [f#3 c#4 a3 d4 c#4 a3 f#3 c#4]
    [g#3 c#4 c4 f4 c#4 c4 g#3 c#4]
  >`,
  H: 'I',
  H2: 'I2',
  B: "<[f#3 ~ ~ d4 ~ ~ f#3 ~] [a3 ~ ~ g#4 ~ ~ a3 ~] [g#3 ~ ~ e4 ~ ~ g#3 ~] [a3 ~ ~ g#4 ~ ~ a3 ~]>",
  B2: "<[a3 ~ ~ f#4 ~ ~ a3 ~] [g#3 ~ ~ e4 ~ ~ g#3 ~] [a3 ~ ~ g#4 ~ ~ a3 ~] [g#3 ~ ~ f4 ~ ~ g#3 ~]>",
  F: 'I',
  F2: "<[e4@2 c#4 e4@2 f#4 a4@2] [b4@2 g#4 e4@2 f#4@2 ~] [a4 g#4 f#4 ~] [~ e4 c#4 ~]>",
})).s("pulse").pw(.25).clip(.9).attack(.002).decay(.6).sustain(.3).release(.02).delay(0.2).delaytime(DOTTED_EIGHTH).delayfeedback(.33).gain(level({menu: 0.058, drive: 0.126, final: 0.309}, {F: 1.2, H: 1.2, I: 1.2})).postgain(1)

chipEcho: note(part({
  I: "<[~ e5 ~ ~ e5 ~ ~ a5] [~ g#5 ~ ~ ~ b4 ~ c#5] [~ c#5 ~ ~ c#5 ~ ~ c#5] [~ g#4 ~ b4 ~ c#5 ~ ~]>",
  I2: "<[~ e5 ~ ~ e5 ~ ~ a5] [~ b5 ~ ~ e5 ~ f#5 ~] [~ a5 ~ g#5 ~ f#5 ~ ~] [~ ~ ~ ~ ~ c#5 ~ ~]>",
  H: 'I',
  H2: 'I2',
  F: 'I',
  F2: 'I2',
})).s("pulse").pw(.48).clip(.9).attack(.002).decay(.3).sustain(.2).release(.02).delay(0.2).delaytime(DOTTED_EIGHTH).delayfeedback(.33).gain(level({menu: 0.033, drive: 0.072, final: 0.177})).pan(0.67).postgain(1)

chipRun: note(part({
  I2: "<~!3 [~@8 c#5 c5 a4 g#4 f#4 f4 e4 c#4]>",
  V2: 'I2',
  C2: 'I2',
  H2: 'I2',
  B2: 'I2',
  F2: 'I2',
})).s("square").clip(.9).attack(.002).decay(.2).sustain(.2).release(.02).gain(level({menu: 0.049, drive: 0.106, final: 0.259})).pan(0.62).postgain(1)

industrial: note(part({
  I2: "<~!3 [~@8 c#4@5 f4 e4 c#4, ~@8 c#5 c5 a4 g#4 f#4 ~@3]>",
  V: "<[a3 e4 c#4 g#4 e4 c#4 a3 e4] [g#3 c#4 b3 e4 c#4 b3 g#3 c#4] ~!2>",
  V2: "<[f#3 c#4 a3 d4 c#4 a3 f#3 c#4] [a3 e4 c#4 g#4 e4 c#4 a3 e4] ~!2>",
  C2: `<
    [g#3 c#4 b3 e4 c#4 b3 g#3 c#4]
    [a3 e4 c#4 f#4 e4 c#4 a3 e4]
    ~
    [~@8 c#4@2 [c4,a4] g#4 g#3@2 [c#4,e4] c#4, ~@8 c#5 c5 ~@2 f#4 f4 ~@2]
  >`,
  H: "<[e4@2 c#4 e4@2 f#4 a4@2] ~!3>",
  H2: "<~!2 [a4 g#4 f#4 ~] [~@4 e4@2 b3@2 c#4@5 f4 e4 c#4, ~@8 c#5 c5 a4 g#4 f#4 ~@3]>",
  B: "<~!2 [g#3 ~ ~ e4 ~ ~ g#3 ~] [a3 ~ ~ g#4 ~ ~ a3 ~]>",
  B2: "<~!3 [g#3@2 ~@4 f4 ~ c#5 c5 a4 g#4 g#3@2 e4 c#4, ~@12 f#4 f4 ~@2]>",
  F2: "<~ [b4@2 g#4 e4@2 f#4@2 ~] [a4 g#4 ~ ~] ~>",
})).s("sawtooth").lpf(2600).lpq(6).shape(.35).attack(.001).decay(.3).sustain(.5).release(.03).delay(0.15).delaytime(DOTTED_EIGHTH).delayfeedback(.33).gain(level({menu: 0.079, drive: 0.171, final: 0.42}, {B2: 0.85, F2: 1.2, H: 1.2, H2: 0.85, I2: 0.85})).postgain(1)

leadGuitar: note(part({
  H: "<[e4@2 c#4 e4@2 f#4 a4@2] [g#4@2 ~ e4 b3@2 c#4@2] [c#4@2 a3 c#4@2 e4 c#4@2] [g#3 b3 c#4 ~]>",
  H2: "~",
  F2: "<~!2 [a4 g#4 f#4 ~] ~>",
})).s("leadgtr").clip(1).decay(1).sustain(.4).room(.3).delay(0.22).delaytime(DOTTED_EIGHTH).delayfeedback(.33).gain(level({menu: 0.302, drive: 0.653, final: 1.6})).pan(0.42).postgain(1)

riff: note(part({
  I: `<
    [~@3 d1 d1@2 d1@2 ~@3 d1 d1@2 d1@2]
    [~@6 e1@2 e1 e1@2 ~@3 e1@2, ~@47 f#1]
    [~@2 f#1 ~@3 f#1@2 ~@3 f#1@2 f#1 f#1@2]
    [~@5 c#1 c#1@2 c#1@2 c#1@2 d1@2 c#1@2]
  >`,
  I2: `<
    [~@3 d1 d1@2 d1@2 ~@3 d1 d1@2 d1@2]
    [~@6 e1@2 e1 e1@2 ~@3 e1@2, ~@47 f#1]
    [~@2 f#1 ~@3 f#1@2 ~@3 f#1@2 f#1 f#1@2]
    [~@5 e1 e1@2 e1@2 e1@2 f1@2 e1@2, ~@47 f#1]
  >`,
  V: `<
    [~@3 f#1@3 f#1@6 f#1@6 f#1@6 f#1@3 f#1@3 f#1@6 f#1@6 ~@5 c#1]
    [~@6 c#1@6 ~@6 c#1@6 c#1@3 c#1@6 c#1@6 c#1@6 ~@2 d1]
    [~ d1 d1@2 d1@2 d1@2 d1 d1 d1@2 d1@2 d1@2]
    [~@9 e1@6 ~@3 e1@6 ~@9 e1@6 ~@8 b1]
  >`,
  V2: `<
    [b1@3 b1@3 b1@6 b1@6 b1@6 b1@3 b1@3 b1@6 b1@6 ~@5 f#1]
    [~@6 f#1@6 ~@6 f#1@6 f#1@3 f#1@6 f#1@6 f#1@6 ~@2 c#1]
    [c#1 c#1 c#1@2 c#1@2 c#1@2 c#1 c#1 c#1@2 c#1@2 c#1@2]
    [~@9 c#1@6 ~@3 c#1@6 ~@9 c#1@6 ~@8 d1]
  >`,
  C: `<
    [~@2 d1@2 d1@2 d1 d1 d1@2 d1@2 d1@2 d1 d1, ~@47 e1]
    [e1@2 e1 e1 e1@2 e1@2 e1@2 e1 e1 e1@2 e1@2, ~@47 c#1]
    [~@2 c#1@2 c#1@2 c#1 c#1 c#1@2 c#1@2 c#1@2 c#1 c#1, ~@47 f#1]
    [~ f#1 f#1@2 f#1 f#1 f#1@2 f#1@2 f#1@2 g1@2 f#1@2, ~@47 c#1]
  >`,
  C2: `<
    [~@2 c#1@2 c#1@2 c#1 c#1 c#1@2 c#1@2 c#1@2 c#1 c#1, ~@47 d1]
    [~@2 d1 d1 d1@2 d1@2 d1@2 d1 d1 d1@2 d1@2, ~@47 b1]
    [~@2 b1@2 b1@2 b1 b1 b1@2 b1@2 b1@2 b1 b1, ~@47 c#1]
    [~ c#1 c#1@2 c#1 c#1 c#1@2 c#1@2 c#1@2 d1@2 c#1@2]
  >`,
  H: `<
    [~ ~ d1 d1 ~ ~ ~ d1]
    [~ ~ ~ e1 ~ ~ e1 e1, ~@47 f#1]
    [f#1 f#1 f#1 ~ ~ f#1 f#1 f#1]
    [~ ~ ~ c#1 ~ ~ ~ ~]
  >`,
  H2: "<[~ ~ d1 d1 ~ ~ ~ d1] [~ ~ ~ e1 ~ ~ e1 e1, ~@47 a1] [a1 a1 a1 ~ ~ a1 a1 a1] [~ ~ ~ e1 ~ ~ ~ ~]>",
  B: `<
    [~@6 b1@2 ~@5 b1@2 ~]
    [~@3 f#1@2 ~ f#1@2 ~@2 f#1@2 ~ f#1 f#1@2]
    [~@6 c#1@2 ~@5 c#1@2 ~]
    [~@3 f#1@2 ~ f#1@2 ~@4 g1@2 ~@2]
  >`,
  B2: `<
    [~@6 d1@2 ~@5 d1@2 ~]
    [~@3 e1@2 ~ e1@2 ~@2 e1@2 ~ e1 e1@2]
    [~@6 f#1@2 ~@5 f#1@2 ~]
    [~@9 c#1@6 ~@3 c#1@6 ~@12 d1@6 ~@5 d1]
  >`,
  F: `<
    [~@2 d1 d1 d1@2 d1@2 d1@2 d1 d1 d1@2 d1@2, ~@47 e1]
    [~@2 e1@2 e1@2 e1 e1 e1@2 e1 e1 e1@2 e1@2, ~@47 c#1]
    [~ c#1 c#1@2 c#1@2 c#1@2 c#1 c#1 c#1@2 c#1@2 c#1@2, ~@47 f#1]
    [~@2 f#1@2 f#1@2 f#1@2 ~@3 f#1@2 f#1 f#1@2, ~@47 b1]
  >`,
  F2: `<
    [b1@2 b1 b1 b1@2 b1@2 b1@2 b1 b1 b1@2 b1@2, ~@47 e1]
    [~@2 e1@2 e1@2 e1 e1 e1@2 e1 e1 e1@2 e1@2, ~@47 f#1]
    [~ f#1 f#1@2 f#1@2 f#1@2 f#1 f#1 f#1@2 f#1@2 f#1@2, ~@47 c#1]
    [~@2 c#1@2 c#1@2 c#1@2 ~@3 c#1@2 c#1 c#1@2]
  >`,
})).s("bassvi_palm").clip(1).decay(0.4).sustain(0).gain(level({menu: 0.569, drive: 0.628, final: 0.61}, {B: 0.5, H2: 0.5})).velocity("[1 0.55 1 1 1 0.55 1 1 1 1 1 1 1 1 1 1]").layer(x => x.n(0).pan(.05), x => x.n(1).pan(.95)).postgain(1)

ring: note(part({
  I: "<[~@24 d1@9 ~@14 e1] [~@3 e1@3 ~@5 e1@3 ~@2] [~@9 f#1@9 ~@6 f#1@9 ~@14 c#1] [c#1@15 ~@32 d1]>",
  I2: "<[~@24 d1@9 ~@14 e1] [~@3 e1@3 ~@5 e1@3 ~@2] [~@9 f#1@9 ~@6 f#1@9 ~@14 e1] e1>",
  V: "<~!2 [~@47 e1] [~ e1]>",
  V2: "<~!2 [~@47 c#1] [~ c#1]>",
  C2: "<~!3 [~@47 d1]>",
  H: `<
    [~@24 d1@9 d1@9 ~@5 e1]
    [~@3 e1@3 ~@2 e1@4 ~@4]
    [~@18 f#1@12 ~@17 c#1]
    [~@3 c#1@3 ~@2 c#1@3 c#1@5, ~@47 d1]
  >`,
  H2: `<
    [~@24 d1@9 d1@9 ~@5 e1]
    [e1@3 e1@3 ~@2 e1@4 ~@4]
    [~@18 a1@12 ~@17 e1]
    [~@3 e1@3 ~@2 e1@3 e1@5, ~@47 b1]
  >`,
  B: "<[b1@18 ~@6 b1@15 ~@8 f#1] [~@47 c#1] [c#1@18 ~@6 c#1@15 ~@8 f#1] [~@24 f#1@12 ~@11 d1]>",
  B2: "<[~@24 d1@15 ~@8 e1] [e1@9 ~@38 f#1] [~@24 f#1@15 ~@8 c#1] [~ c#1]>",
  F: "<~!3 [~ f#1]>",
  F2: "<~!3 [d1 c#1]>",
})).s("bassvi_ring").clip(1).decay(3).sustain(0).gain(level({menu: 0.477, drive: 0.526, final: 0.511}, {B: 0.75, B2: 0.5, H2: 0.75, I: 0.5})).velocity("[1 1 1 1 1 1 0.7 1 1 1 1 1 1 1 1 1]").layer(x => x.n(0).pan(.05), x => x.n(1).pan(.95)).postgain(1)

tremolo: note(part({
  V: "<f#2*16!3 ~>",
  C: 'V',
  F: 'V',
})).s("bassvi_palm").clip(1).decay(0.2).sustain(0).gain(level({menu: 0, drive: 0, final: 0.153}, {C: 0.9, F: 0.9, V: 0.9})).velocity("[0.9 1.1]*8").layer(x => x.n(0).pan(.05), x => x.n(1).pan(.95)).postgain(1)

bass: note(part({
  I: `<
    [d2@3 d2 d2@2 d2@2 d2@3 d2 d2@2 d2@2]
    [e1@3 e1@3 e1@2 e1 e1@2 e1@3 e1@2]
    [f#1@2 f#1 f#1@3 f#1@2 f#1@3 f#1@2 f#1 f#1@2]
    [c#2@5 c#2 c#2@2 c#2@2 c#2@2 d2@2 c#2@2]
  >`,
  I2: `<
    [d2@3 d2 d2@2 d2@2 d2@3 d2 d2@2 d2@2]
    [e1@3 e1@3 e1@2 e1 e1@2 e1@3 e1@2]
    [f#1@2 f#1 f#1@3 f#1@2 f#1@3 f#1@2 f#1 f#1@2]
    [e1@5 e1 e1@2 e1@2 e1@2 f1@2 e1@2]
  >`,
  V: `<
    [f#1 f#1 f#1@2 f#1@2 f#1@2 f#1 f#1 f#1@2 f#1@4]
    [c#2@2 c#2@4 c#2@2 c#2 c#2@2 c#2@2 c#2@3]
    [d2 d2 d2@2 d2@2 d2@2 d2 d2 d2@2 d2@2 d2@2]
    [e1@3 e1@3 e1@2 e1@3 e1@5]
  >`,
  V2: `<
    [b1 b1 b1@2 b1@2 b1@2 b1 b1 b1@2 b1@4]
    [f#1@2 f#1@4 f#1@2 f#1 f#1@2 f#1@2 f#1@3]
    [c#2 c#2 c#2@2 c#2@2 c#2@2 c#2 c#2 c#2@2 c#2@2 c#2@2]
    [c#2@3 c#2@3 c#2@2 c#2@3 c#2@5]
  >`,
  C: `<
    [d2@2 d2@2 d2@2 d2 d2 d2@2 d2@2 d2@2 d2 d2]
    [e1@2 e1 e1 e1@2 e1@2 e1@2 e1 e1 e1@2 e1@2]
    [c#2@2 c#2@2 c#2@2 c#2 c#2 c#2@2 c#2@2 c#2@2 c#2 c#2]
    [f#1 f#1 f#1@2 f#1 f#1 f#1@2 f#1@2 f#1@2 g1@2 f#1@2]
  >`,
  C2: `<
    [c#2@2 c#2@2 c#2@2 c#2 c#2 c#2@2 c#2@2 c#2@2 c#2 c#2]
    [d2@2 d2 d2 d2@2 d2@2 d2@2 d2 d2 d2@2 d2@2]
    [b1@2 b1@2 b1@2 b1 b1 b1@2 b1@2 b1@2 b1 b1]
    [c#2 c#2 c#2@2 c#2 c#2 c#2@2 c#2@2 c#2@2 d2@2 c#2@2]
  >`,
  H: `<
    [d2@4 d2@2 d2@2 d2@3 d2@3 d2@2]
    [e1@3 e1@3 e1@2 e1@4 e1@2 e1@2]
    [f#1 f#1 f#1 f#1@2 f#1 f#1 f#1]
    [c#2@3 c#2@3 c#2@2 c#2@3 c#2@5]
  >`,
  H2: `<
    [d2@4 d2@2 d2@2 d2@3 d2@3 d2@2]
    [e1@3 e1@3 e1@2 e1@4 e1@2 e1@2]
    [a1 a1 a1 a1@2 a1 a1 a1]
    [e1@3 e1@3 e1@2 e1@3 e1@5]
  >`,
  B: `<
    [b1@6 b1@2 b1@5 b1@3]
    [f#1@3 f#1@3 f#1@4 f#1@3 f#1 f#1@2]
    [c#2@6 c#2@2 c#2@5 c#2@3]
    [f#1@3 f#1@3 f#1@2 f#1@4 g1@4]
  >`,
  B2: `<
    [d2@6 d2@2 d2@5 d2@3]
    [e1@3 e1@3 e1@4 e1@3 e1 e1@2]
    [f#1@6 f#1@2 f#1@5 f#1@3]
    [c#2@3 c#2@3 c#2@2 c#2@4 d2@4]
  >`,
  F: `<
    [d2@2 d2 d2 d2@2 d2@2 d2@2 d2 d2 d2@2 d2@2]
    [e1@2 e1@2 e1@2 e1 e1 e1@2 e1 e1 e1@2 e1@2]
    [c#2 c#2 c#2@2 c#2@2 c#2@2 c#2 c#2 c#2@2 c#2@2 c#2@2]
    [f#1@2 f#1@2 f#1@2 f#1@2 f#1@3 f#1@2 f#1 f#1@2]
  >`,
  F2: `<
    [b1@2 b1 b1 b1@2 b1@2 b1@2 b1 b1 b1@2 b1@2]
    [e1@2 e1@2 e1@2 e1 e1 e1@2 e1 e1 e1@2 e1@2]
    [f#1 f#1 f#1@2 f#1@2 f#1@2 f#1 f#1 f#1@2 f#1@2 f#1@2]
    [c#2@2 c#2@2 c#2@2 c#2@2 c#2@3 c#2@2 c#2 c#2@2]
  >`,
})).s("synthbass").clip(1).lpf(1300).gain(level({menu: 0, drive: 0.073, final: 0.083})).velocity("[1.2 0.8]*8").postgain(1)

sub: note(part({
  I: `<
    [d1@2 d1 d1 d1@2 d1 d1]
    [e1@3 e1@3 e1@2 e1 e1@2 e1@3 e1@2]
    [f#1@2 f#1 f#1@3 f#1@2 f#1@3 f#1@2 ~ f#1@2]
    [c#1@2 ~ c#1 c#1 c#1 d1 c#1]
  >`,
  I2: `<
    [d1@2 d1 d1 d1@2 d1 d1]
    [e1@3 e1@3 e1@2 e1 e1@2 e1@3 e1@2]
    [f#1@2 f#1 f#1@3 f#1@2 f#1@3 f#1@2 ~ f#1@2]
    [e1@2 ~ e1 e1 e1 f1 e1]
  >`,
  V: `<
    [f#1 f#1 f#1 f#1 f#1 f#1 f#1@2]
    [c#1@2 c#1@4 c#1@2 c#1 c#1@2 c#1@2 c#1@3]
    d1*8
    [e1@3 e1@3 e1@2 e1@3 e1@5]
  >`,
  V2: `<
    [b1 b1 b1 b1 b1 b1 b1@2]
    [f#1@2 f#1@4 f#1@2 f#1 f#1@2 f#1@2 f#1@3]
    c#1*8
    [c#1@3 c#1@3 c#1@2 c#1@3 c#1@5]
  >`,
  C: "<d1*8 e1*8 c#1*8 [f#1 f#1 f#1 f#1 f#1 f#1 g1 f#1]>",
  C2: "<c#1*8 d1*8 b1*8 [c#1 c#1 c#1 c#1 c#1 c#1 d1 c#1]>",
  H: `<
    [d1@4 d1@2 d1@2 d1@3 d1@3 d1@2]
    [e1@3 e1@3 e1@2 e1@4 e1@2 e1@2]
    [f#1 f#1 f#1 f#1@2 f#1 f#1 f#1]
    [c#1@3 c#1@3 c#1@2 c#1@3 c#1@5]
  >`,
  H2: `<
    [d1@4 d1@2 d1@2 d1@3 d1@3 d1@2]
    [e1@3 e1@3 e1@2 e1@4 e1@2 e1@2]
    [a1 a1 a1 a1@2 a1 a1 a1]
    [e1@3 e1@3 e1@2 e1@3 e1@5]
  >`,
  B: `<
    [b1@6 b1@2 b1@5 b1@3]
    [f#1@3 f#1@3 f#1@4 f#1@3 ~ f#1@2]
    [c#1@6 c#1@2 c#1@5 c#1@3]
    [f#1@3 f#1@3 f#1@2 f#1@4 g1@4]
  >`,
  B2: `<
    [d1@6 d1@2 d1@5 d1@3]
    [e1@3 e1@3 e1@4 e1@3 ~ e1@2]
    [f#1@6 f#1@2 f#1@5 f#1@3]
    [c#1@3 c#1@3 c#1@2 c#1@4 d1@4]
  >`,
  F: "<d1*8 e1*8 c#1*8 [f#1@2 f#1@2 f#1@2 f#1@2 f#1@3 f#1@2 ~ f#1@2]>",
  F2: "<b1*8 e1*8 f#1*8 [c#1@2 c#1@2 c#1@2 c#1@2 c#1@3 c#1@2 ~ c#1@2]>",
})).s("sine").penv(12).pdecay(.04).attack(.001).decay(.35).sustain(.2).release(.05).gain(level({menu: 0.219, drive: 0.181, final: 0.219})).postgain(1)

drums: s(part({
  I: `<
    [[powerkick,hat,crash] ~ hat powerkick [hat,powersnare] ~ [powerkick,halfhat] ~ [powerkick,hat] ~ hat powerkick [hat,powersnare] ~ [powerkick,halfhat] ~]
    [[powerkick,hat] ~ hat powerkick [hat,powersnare] ~ [powerkick,halfhat] ~ [powerkick,hat] powerkick hat powerkick [hat,powersnare] ~ [powerkick,halfhat] ~]
    [[powerkick,hat] ~ [powerkick,hat] powerkick [hat,powersnare] ~ [powerkick,halfhat] ~ [powerkick,hat] ~ hat powerkick [hat,powersnare] powerkick [powerkick,halfhat] ~]
    [[powerkick,hat] ~ hat ~ [hat,powersnare] powerkick [powerkick,halfhat] ~ [powerkick,hat] ~ [powerkick,hat] ~ [hat,powersnare] tommid [powerkick,halfhat,tommid] tommid]
  >`,
  V: `<
    [[powerkick,hat,crash] powerkick [powerkick,hat] ~ hat ~ [powerkick,halfhat] ~ [powerkick,hat,powersnare] powerkick [powerkick,hat] ~ hat ~ halfhat ~]
    [[powerkick,hat] ~ [powerkick,hat] ~ hat ~ [powerkick,halfhat] ~ [powerkick,hat,powersnare] powerkick hat powerkick hat powerkick halfhat ~]
    [[powerkick,hat] powerkick [powerkick,hat] ~ hat ~ [powerkick,halfhat] ~ [powerkick,hat,powersnare] powerkick [powerkick,hat] ~ hat ~ [powerkick,halfhat] ~]
    [[powerkick,hat] ~ hat powerkick hat ~ [powerkick,halfhat] ~ [powerkick,hat,powersnare] ~ hat powerkick hat tommid [halfhat,tommid] tommid]
  >`,
  C: `<
    [[powerkick,hat,crash] ~ [powerkick,hat] ~ [hat,powersnare] ~ [powerkick,halfhat] powerkick [powerkick,hat] ~ [powerkick,hat] ~ [hat,powersnare] ~ [powerkick,halfhat] powerkick]
    [[powerkick,hat] ~ [powerkick,hat] powerkick [hat,powersnare] ~ [powerkick,halfhat] ~ [powerkick,hat] ~ [powerkick,hat] powerkick [hat,powersnare] ~ [powerkick,halfhat] ~]
    [[powerkick,hat] ~ [powerkick,hat] ~ [hat,powersnare] ~ [powerkick,halfhat] powerkick [powerkick,hat] ~ [powerkick,hat] ~ [hat,powersnare] ~ [powerkick,halfhat] powerkick]
    [[powerkick,hat] powerkick [powerkick,hat] ~ [hat,powersnare] powerkick [powerkick,halfhat] ~ [powerkick,hat] ~ [powerkick,hat] ~ [hat,powersnare] tommid [powerkick,halfhat,tommid] tommid]
  >`,
  H: `<
    [[powerkick,hat,crash] ~ hat ~ [hat,powersnare] ~ [powerkick,halfhat] ~ [powerkick,hat] ~ hat powerkick [hat,powersnare] ~ [powerkick,halfhat] ~]
    [[powerkick,hat] ~ hat powerkick [hat,powersnare] ~ [powerkick,halfhat] ~ [powerkick,hat] ~ hat ~ [hat,powersnare] ~ [powerkick,halfhat] ~]
    [[powerkick,hat] [powerkick,hat] [hat,powersnare] [powerkick,halfhat] hat [powerkick,hat] [hat,powersnare] [powerkick,halfhat]]
    [[powerkick,hat] ~ hat powerkick [hat,powersnare] ~ [powerkick,halfhat] ~ [powerkick,hat] ~ hat powerkick [hat,powersnare] tommid [halfhat,tommid] tommid]
  >`,
  B: `<
    [[powerkick,hat,crash] ~ hat ~ hat ~ [powerkick,halfhat] ~ [powerkick,hat,powersnare] ~ hat ~ hat powerkick halfhat ~]
    [[powerkick,hat] ~ hat powerkick hat ~ [powerkick,halfhat] ~ [hat,powersnare] ~ [powerkick,hat] ~ hat powerkick [powerkick,halfhat] ~]
    [[powerkick,hat] ~ hat ~ hat ~ [powerkick,halfhat] ~ [powerkick,hat,powersnare] ~ hat ~ hat powerkick halfhat ~]
    [[powerkick,hat] ~ hat powerkick hat ~ [powerkick,halfhat] ~ [powerkick,hat,powersnare] ~ hat ~ [powerkick,hat] tommid [halfhat,tommid] tommid]
  >`,
  F: `<
    [[powerkick,hat,crash] ~ [powerkick,hat] powerkick [hat,powersnare] ~ [powerkick,halfhat] ~ [powerkick,hat] ~ [powerkick,hat] powerkick [hat,powersnare] ~ [powerkick,halfhat] ~]
    [[powerkick,hat] ~ [powerkick,hat] ~ [hat,powersnare] ~ [powerkick,halfhat] powerkick [powerkick,hat] ~ [powerkick,hat] powerkick [hat,powersnare] ~ [powerkick,halfhat] ~]
    [[powerkick,hat] powerkick [powerkick,hat] ~ [hat,powersnare] ~ [powerkick,halfhat] ~ [powerkick,hat] powerkick [powerkick,hat] ~ [hat,powersnare] ~ [powerkick,halfhat] ~]
    [[powerkick,hat] ~ [powerkick,hat] ~ [hat,powersnare] ~ [powerkick,halfhat] ~ [powerkick,hat] ~ hat powerkick [hat,powersnare] [powerkick,tommid] [powerkick,halfhat,tommid] tommid]
  >`,
})).gain(level({menu: 0, drive: 0.448, final: 0.51})).fmap(byDrum({crash: 0.66, halfhat: 0.23, hat: 0.33, powerkick: 1, powersnare: 0.91, tommid: 0.54})).velocity("[1.15 0.9 0.8 0.9 1.15 0.9 1.15 0.9 1.15 0.9 0.8 0.9 1.15 0.9 1.15 1.35]").pan(0.42).postgain(1)

blast: s(part({
  I: `<
    [crash powerkick powerkick ~ crash ~@3 crash powerkick powerkick ~ crash ~@3]
    [crash powerkick powerkick ~ crash ~@3 crash ~ powerkick ~ crash ~@3]
    [crash powerkick ~@2 [powerkick,crash] powerkick ~ powerkick crash powerkick powerkick ~ [powerkick,crash] ~@2 powerkick]
    [crash powerkick powerkick powerkick crash ~@3 crash powerkick ~ powerkick crash ~@3]
  >`,
  V: `<
    [crash ~@2 powerkick crash ~@3 crash ~@2 powerkick crash ~@3]
    [crash powerkick ~ powerkick crash ~@3 crash ~ powerkick ~ crash ~@3]
    [crash ~@2 powerkick crash powerkick ~ powerkick crash ~@2 powerkick crash powerkick ~ powerkick]
    [crash powerkick powerkick ~ crash ~@3 crash powerkick powerkick ~ crash ~@3]
  >`,
  C: `<
    [crash powerkick ~ powerkick crash ~@3 crash powerkick ~ powerkick crash ~@3]
    [crash powerkick ~@2 crash ~@3 crash powerkick ~@2 crash ~@3]
    [crash powerkick ~ powerkick crash powerkick ~@2 crash powerkick ~ powerkick crash powerkick ~@2]
    [crash ~@2 powerkick crash ~@3 crash powerkick ~ powerkick crash ~@3]
  >`,
  H: `<
    [crash powerkick powerkick powerkick crash ~@3 crash powerkick powerkick ~ crash ~@3]
    [crash powerkick powerkick ~ crash ~@3 crash powerkick powerkick powerkick crash ~@3]
    [crash powerkick ~ powerkick crash powerkick ~ powerkick [powerkick,crash] powerkick ~ powerkick crash powerkick ~ powerkick]
    [crash powerkick powerkick ~ crash ~@3 crash powerkick powerkick ~ crash ~@3]
  >`,
  B: `<
    crash*2!2
    [crash powerkick powerkick powerkick powerkick powerkick ~ powerkick crash powerkick powerkick powerkick powerkick ~ powerkick powerkick]
    crash*2
  >`,
  F: `<
    [crash powerkick ~@2 crash ~@3 crash powerkick ~@2 crash ~@3]
    [crash powerkick ~ powerkick crash ~@3 crash powerkick ~@2 crash ~@3]
    [crash ~@2 powerkick crash powerkick ~ powerkick crash ~@2 powerkick crash powerkick ~ powerkick]
    [crash powerkick ~ powerkick crash ~@3 crash powerkick powerkick ~ crash ~@3]
  >`,
})).gain(level({menu: 0, drive: 0, final: 0.912})).fmap(byDrum({crash: 0.31, powerkick: 1})).velocity("[1 1 1.1 1 1 1 1 1]*2").pan(0.61).postgain(1)

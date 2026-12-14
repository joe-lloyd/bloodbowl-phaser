setcpm(168 / 4)
samples('./audio/strudel.json')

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
const level = (layers, sections = {}) => arrange(...FORM.map((name) => [4, pure(layers[layerOf(name)] * (lookup(sections, name) ?? 1))]))
const byDrum = (levels) => (value) => ({...value, gain: value.gain * (levels[value.s] ?? 1)})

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
})).s("pulse").pw(0.13).clip(.9).attack(.002).decay(.6).sustain(.3).release(.02).delay(0.15).delaytime(DOTTED_EIGHTH).delayfeedback(.33).gain(level({menu: 0.142, drive: 0.138, final: 0.154, blend: 0.156}, {G: 0.55, H: 0.75, K: 0.7, M: 0.7, N: 0.6, P: 0.7, U: 0.4, Y: 0.7})).postgain(1)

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
})).s("pulse").pw(0.13).clip(.9).attack(.002).decay(.6).sustain(.3).release(.02).delay(0.15).delaytime(DOTTED_EIGHTH).delayfeedback(.33).gain(level({menu: 0.046, drive: 0.044, final: 0.049, blend: 0.05}, {H: 0.75})).pan(0.74).postgain(1)

chipLow: note(part({
  C: "<[b4 g4 e4 d4] [a4 d4 d4 e4] [e4 a3 a4 e4] [d4 c#4 a3 f#3]>",
  F: 'C',
  X: 'C',
})).s("pulse").pw(0.13).clip(.9).attack(.002).decay(.6).sustain(.3).release(.02).delay(0.15).delaytime(DOTTED_EIGHTH).delayfeedback(.33).gain(level({menu: 0.065, drive: 0.064, final: 0.071, blend: 0.072})).pan(0.66).postgain(1)

chipArp: note(part({
  F: `<
    [~ e4 ~ b4 ~ e5 ~ b4 ~ e4 ~ e5 ~ b4 ~ e4]
    [~ a5 ~ d6 ~ a5 ~ d5 ~ d6 ~ a5 ~ d5 ~ d5]
    [~ a5 ~ e5 ~ a4 ~ a5 ~ e5 ~ a4 ~ a4 ~ e5]
    [~ f#5 ~ b4 ~ b5 ~ f#5 ~ b4 ~ b4 ~ f#5 ~ b5]
  >`,
})).s("pulse").pw(0.13).clip(.9).attack(.002).decay(.6).sustain(.3).release(.02).delay(0.15).delaytime(DOTTED_EIGHTH).delayfeedback(.33).gain(level({menu: 0.034, drive: 0.033, final: 0.037, blend: 0.037})).postgain(1)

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
})).s("square").fm(.8).fmh(2).crush(6).vib(9.3).vibmod(.16).attack(.004).release(.03).hpf(185).lpf(6800).pdecay(.03).delay(0.25).delaytime(DOTTED_EIGHTH).delayfeedback(.33).penv(part({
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
})).gain(level({menu: 0.08, drive: 0.158, final: 0.189, blend: 0.176}, {A: 0.8, K: 0.5, N: 0.6})).postgain(1)

scream: note(part({
  C: "<[b7 ~ ~ f#7 ~ ~ d7 ~] [~ ~ ~ b6 ~ ~ e7 ~] [e7 ~ ~ c#7 ~ f#7 e7 ~] [~ ~ ~ b6 ~ g6 f#6 ~]>",
  H: "<[b7 ~ ~ f#7 ~ ~ ~ ~] [~ ~ ~ b6 ~ ~ ~ ~] [~ ~ ~ c#7 ~ f#7 ~ ~] [d7 ~ ~ b6 ~ g6 f#6 ~]>",
  F: 'H',
})).s("square").fm(.8).fmh(2).crush(6).vib(9.3).vibmod(.16).attack(.004).release(.03).hpf(185).lpf(6800).penv(-7).pdecay(.03).delay(0.15).delaytime(DOTTED_EIGHTH).delayfeedback(.33).gain(level({menu: 0, drive: 0, final: 0.096, blend: 0.032})).pan(0.71).postgain(1)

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
})).s("cleangtr").delay(0.25).delaytime(DOTTED_EIGHTH).delayfeedback(.33).gain(level({menu: 0.067, drive: 0.064, final: 0.06, blend: 0.068}, {G: 2.75, I: 2.75, K: 1.2, M: 1.2, P: 1.2, U: 2.1, Y: 1.2})).velocity("[1.25 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1]").pan(0.56).postgain(1)

pad: note(part({
  A: "<[[b3,g4,e4]] [[f#4,d5,b4]] [[g#4,e5,c#5]] [[e4,c#5,a4]]>",
  I: 'A',
  C: "<[[b3,g4,e4]] [[a4,f#5,d5]] [[e4,c#5,a4]] [[f#4,d5,b4]]>",
  G: "<[[c#4,a4,f#4]] [[e4,c#5,a4]] [[g#4,e5,c#5]] [[f#4,d5,b4]]>",
  H: 'C',
  F: 'C',
  X: 'C',
})).s("triangle").lpf(1800).attack(.13).release(.31).gain(level({menu: 0.011, drive: 0.01, final: 0.01, blend: 0.011})).pan(0.61).postgain(1)

marimba: note(part({
  A: "<[e5 g4 f#5 g4] [g5 e5 c#5 b4] [c#5 f#4 e5 a4] [f#5 e5 b4 g4]>",
  C: `<
    [[b4,b5] ~ [g4,g5] [f#4,f#5] [e4,e5] ~ [d4,d5] [b3,b4]]
    [[a4,a5] [f#4,f#5] [d4,d5] [b3,b4] [d4,d5] ~ [e4,e5] [f#4,f#5]]
    [[e4,e5] [c#4,c#5] [a3,a4] [c#4,c#5] [a4,a5] [f#4,f#5] [e4,e5] [c#4,c#5]]
    [[d4,d5] ~ [c#4,c#5] [b3,b4] [a3,a4] [g3,g4] [f#3,f#4] ~]
  >`,
  P: "<[e4 f#4] [g4 e4 c#4 b3] [c#4 a3 f#3 a3 e4 c#4 a3 ~] [f#4 ~ e4 c#4 b3 a3 g3 f#3]>",
  M: `<
    [[e4,e5] b3 [g3,g4] b3 [f#4,f#5] b3 [g3,g4] b3]
    [[g4,g5] f#4 [e4,e5] d4 [c#4,c#5] ~ [b3,b4] d4]
    [[c#4,c#5] a3 [f#3,f#4] a3 [e4,e5] c#4 [a3,a4] c#4]
    [[f#4,f#5] ~ [e4,e5] c#4 [b3,b4] a3 [g3,g4] f#3]
  >`,
  M2: `<
    [[e4,e5] [b3,b4] [g3,g4] [b3,b4] [f#4,f#5] [b3,b4] [g3,g4] [b3,b4]]
    [[g4,g5] [f#4,f#5] [e4,e5] [d4,d5] [c#4,c#5] ~ [b3,b4] [d4,d5]]
    [[c#4,c#5] [a3,a4] [f#3,f#4] [a3,a4] [e4,e5] [c#4,c#5] [a3,a4] [c#4,c#5]]
    [[f#4,f#5] ~ [e4,e5] [c#4,c#5] [b3,b4] [a3,a4] [g3,g4] [f#3,f#4]]
  >`,
  K: 'M',
  U: "<[e4 g3 f#4 g3] [g4 e4 c#4 b3] [c#4 f#3 e4 a3] [f#4 e4 b3 g3]>",
  P2: 'M2',
  Y: 'U',
  H: 'C',
  F: `<
    [b5 ~ g5 f#5 e5 ~ d5 b4]
    [a5 f#5 d5 b4 d5 ~ e5 f#5]
    [e5 c#5 a4 c#5 a5 f#5 e5 c#5]
    [d5 ~ c#5 b4 a4 g4 f#4 ~]
  >`,
  N: `<
    [[b4,b5] ~ [g4,g5] f#4 [e4,e5] ~ [d4,d5] b3]
    [[a4,a5] f#4 [d4,d5] b3 [d4,d5] ~ [e4,e5] f#4]
    [[e4,e5] c#4 [a3,a4] c#4 [a4,a5] f#4 [e4,e5] c#4]
    [[d4,d5] ~ [c#4,c#5] b3 [a3,a4] g3 [f#3,f#4] ~]
  >`,
  X: 'F',
})).s("gm_marimba:3").delay(0.25).delaytime(DOTTED_EIGHTH).delayfeedback(.33).gain(level({menu: 0.146, drive: 0.153, final: 0.169, blend: 0.171}, {A: 0.55, C2: 0.8, H: 0.85, K: 1.55, M: 1.35, M2: 1.15, P: 1.15, U: 1.55, Y: 1.55})).postgain(1)

rhodes: note(part({
  M2: "<[e4 g3 f#4 g3] [g4 e4 c#4 b3] [c#4 f#3 e4 a3] [f#4 e4 b3 g3]>",
  Y: `<
    [[e3,b3] ~ ~ [e3,b3] ~ [e3,b3] ~ ~]
    [[b3,f#4] ~ ~ [b3,f#4] ~ [b3,f#4] ~ ~]
    [[c#3,g#3] ~ ~ [c#3,g#3] ~ [c#3,g#3] ~ ~]
    [[a3,e4] ~ ~ [a3,e4] ~ [a3,e4] ~ ~]
  >`,
  H: `<
    [b5 ~ g5 f#5 e5 ~ d5 b4]
    [a5 f#5 d5 b4 d5 ~ e5 f#5]
    [e5 c#5 a4 c#5 a5 f#5 e5 c#5]
    [d5 ~ c#5 b4 a4 g4 f#4 ~]
  >`,
  C2: 'H',
  N: `<
    [b4 ~ g4 f#4 e4 ~ d4 b3]
    [a4 f#4 d4 b3 d4 ~ e4 f#4]
    [e4 c#4 a3 c#4 a4 f#4 e4 c#4]
    [d4 ~ c#4 b3 a3 g3 f#3 ~]
  >`,
})).s("gm_epiano1:1").delay(0.25).delaytime(DOTTED_EIGHTH).delayfeedback(.33).gain(level({menu: 0.086, drive: 0.082, final: 0.078, blend: 0.088}, {C2: 0.6, H: 0.65, Y: 0.9})).postgain(1)

pizzicato: note(part({
  P2: "<[e4 g3 f#4 g3] [g4 e4 c#4 b3] [c#4 f#3 e4 a3] [f#4 e4 b3 g3]>",
  C2: `<
    [b4 ~ g4 f#4 e4 ~ d4 b3]
    [a4 f#4 d4 b3 d4 ~ e4 f#4]
    [e4 c#4 a3 c#4 a4 f#4 e4 c#4]
    [d4 ~ c#4 b3 a3 g3 f#3 ~]
  >`,
  N: "<[~ e3 ~ e3 ~ e3 ~ e3] [~ d3 ~ d3 ~ d3 ~ d3] [~ a3 ~ a3 ~ a3 ~ a3] [~ b3 ~ b3 ~ b3 ~ b3]>",
})).s("gm_pizzicato_strings:2").delay(0.25).delaytime(DOTTED_EIGHTH).delayfeedback(.33).gain(level({menu: 0.045, drive: 0.043, final: 0.041, blend: 0.046}, {N: 1.8, P2: 1.85})).postgain(1)

slap: note(part({
  A: `<
    [e1 e1 ~ e1 ~ ~ ~ e1]
    [b1 ~@3 f#2 ~@3 b1 b1 ~@6]
    [c#1 ~@5 c#1 ~@4 c#1 c#1 ~@3]
    [a1 ~ ~ a1 ~ ~ ~ e2]
  >`,
  I: "<[e1 ~ ~ e1 b1 e1 ~ ~] [b1 ~ ~ b1 f#2 b1 ~ ~] [c#1 ~ ~ c#1 g#1 c#1 ~ ~] [a1 ~ ~ a1 ~ ~ ~ e2]>",
  C: `<
    [e1 ~@3 e1 ~@3 e1 ~@2 b1 ~@2 e1 ~]
    [d1 ~@3 a1 ~@3 d1 d1 ~@6]
    [a1 ~@3 a1 ~@3 a1 ~@2 e2 ~@2 a1 ~]
    [b1 ~ ~ b1 ~ ~ ~ f#2]
  >`,
  P: "<[e1 ~ ~ e1 ~ ~ ~ e1] [b1 ~@3 f#2 ~@3 b1 b1 ~@6] [c#1 ~ ~ c#1 ~ ~ ~ c#1] [a1 ~ ~ a1 ~ ~ ~ e2]>",
  M: 'P',
  K: 'P',
  U: "<[e1 ~ ~ ~ ~ ~ ~ e1] [b1 ~ ~ ~ ~ b1 ~ ~] [c#1 ~ ~ ~ ~ ~ ~ c#1] [a1 ~ ~ ~ ~ a1 ~ ~]>",
  G: "<[f#1 ~ ~ ~ ~ ~ ~ f#1] [a1 ~ ~ ~ ~ a1 ~ ~] [c#1 ~ ~ ~ ~ ~ ~ c#1] [b1 ~ ~ ~ ~ b1 ~ ~]>",
  Y: `<
    [e1 ~@2 e1 ~@6 e1 ~@5]
    [b1 ~@3 f#2 ~@4 b1 b1 ~@5]
    [c#1 ~@2 c#1 ~@6 c#1 ~@5]
    [a1 ~@3 e2 ~@4 a1 a1 ~@5]
  >`,
  H: `<
    [e1 e1 ~ e1 ~ ~ ~ e1]
    [d1 ~@3 a1 ~@3 d1 d1 ~@6]
    [a1 ~@5 a1 ~@4 a1 a1 ~@3]
    [b1 ~ ~ b1 ~ ~ ~ f#2]
  >`,
  F: 'C',
  N: 'H',
  X: 'C',
})).s("gm_slap_bass_1:2").delay(0.25).delaytime(DOTTED_EIGHTH).delayfeedback(.33).gain(level({menu: 0.06, drive: 0.082, final: 0.101, blend: 0.094}, {G: 0.75, I: 1.1, U: 0.75, Y: 1.2})).postgain(1)

pop: note(part({
  A: "<[~@3 e2 ~@7 e2 ~@4] [~@5 b2 ~@4 b2 ~@5] [~@3 c#2 ~@4 c#2 ~@5 c#2 ~] [~@3 a2 ~@7 a2 ~@3 a2]>",
  I: "<[~@3 e2 ~@9 e2 ~@2] [~@3 b2 ~@9 b2 ~@2] [~@3 c#2 ~@9 c#2 ~@2] [~@3 a2 ~@7 a2 ~@3 a2]>",
  C: "<[~ ~ ~ e2 ~ ~ e2 ~] [~@5 d2 ~@4 d2 ~@5] [~ ~ ~ a2 ~ ~ a2 ~] [~@3 b2 ~@7 b2 ~@3 b2]>",
  P: "<[~@3 e2 ~@7 e2 ~@4] [~@5 b2 ~@4 b2 ~@5] [~@3 c#2 ~@7 c#2 ~@4] [~@3 a2 ~@7 a2 ~@3 a2]>",
  M: 'P',
  K: 'P',
  U: "<[~ ~ ~ e2 ~ ~ ~ ~] [~ ~ ~ ~ ~ ~ ~ b2] [~ ~ ~ c#2 ~ ~ ~ ~] [~ ~ ~ ~ ~ ~ ~ a2]>",
  G: "<[~ ~ ~ f#2 ~ ~ ~ ~] [~ ~ ~ ~ ~ ~ ~ a2] [~ ~ ~ c#2 ~ ~ ~ ~] [~ ~ ~ ~ ~ ~ ~ b2]>",
  Y: "<[~ e2 ~ e2] [~ ~ ~ b2 ~ ~ ~ ~] [~ c#2 ~ c#2] [~ ~ ~ a2 ~ ~ ~ ~]>",
  H: "<[~@3 e2 ~@7 e2 ~@4] [~@5 d2 ~@4 d2 ~@5] [~@3 a2 ~@4 a2 ~@5 a2 ~] [~@3 b2 ~@7 b2 ~@3 b2]>",
  F: 'C',
  N: 'H',
  X: 'C',
})).s("gm_slap_bass_2:1").delay(0.25).delaytime(DOTTED_EIGHTH).delayfeedback(.33).gain(level({menu: 0.041, drive: 0.056, final: 0.069, blend: 0.064}, {G: 0.75, I: 1.1, U: 0.75, Y: 1.2})).postgain(1)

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
})).s("gm_fretless_bass:0").delay(0.25).delaytime(DOTTED_EIGHTH).delayfeedback(.33).gain(level({menu: 0.057, drive: 0.078, final: 0.096, blend: 0.089}, {A: 1.1, G: 0.8, H: 1.1, I: 1.1, K: 1.1, M: 1.1, N: 1.1, P: 1.1, U: 0.8, Y: 1.2})).velocity("[1 1 1 1 1 1 1.1 1 1 1 0.9 1 1 0.9 1 1]").postgain(1)

riff: note(part({
  A: `<
    [e1 e1@2 e1@2 e1 e1@2 e1@2 e1 e1@2 e1@2 e1, ~@47 b1]
    [~@6 b1@5 ~ b1@3 b1@5 ~ b1@5 ~ b1@3 b1@5 ~ b1@5 ~ b1@5 c#2]
    [~@6 c#2@3 c#2@5 ~ c#2@5 ~ c#2@3 c#2@5 ~ c#2@5 ~ c#2@3 c#2@5 ~@3 a1]
    [~@3 a1@5 ~ a1@5 ~@4 a1@5 ~ a1@3 a1@5 ~ a1@5 ~ a1@5 ~@3 e1]
  >`,
  I: `<
    [~@9 e1@4 ~@5 e1@5 ~ e1@5 ~ e1@4 ~@5 e1@5 ~@3 b1, ~ ~ ~ ~ ~ ~ ~ e1]
    [~@9 b1@4 ~@5 b1@5 ~ b1@5 ~ b1@4 ~@5 b1@5 ~@3 c#2, ~ ~ ~ ~ ~ ~ ~ b1]
    [~@9 c#1@4 ~@5 c#2@5 ~ c#2@5 ~ c#1@4 ~@5 c#2@5 ~@3 a1, ~ ~ ~ ~ ~ ~ ~ c#1]
    [~ a1@2 a1@2 ~ a1@2 a1 a1@2 a1@2 a1@2 ~]
  >`,
  C: `<
    [~@18 e1@5 ~ e1@5 ~@4 e1@3 e1@5 ~ e1@5 d2]
    [~@3 d2@2 ~ d2 d2 ~@4 d2@2 d2@2]
    [~@9 a1@5 ~@4 a1@5 ~ a1@5 ~@4 a1@5 ~@4 a1@5 b1]
    [~@2 b1 b1 b1@2 b1@2 ~@3 b1@2 ~ b1 b1, ~@47 e1]
  >`,
  P: "<[~ e1 ~ e1 ~ e1 ~ e1] [~ b1 ~ b1 ~ b1 ~ b1] [~ c#1 ~ c#1 ~ c#1 ~ c#1] [~ a1 ~ a1 ~ a1 ~ a1]>",
  M: 'P',
  K: 'P',
  G: "<[~ f#1] [~ a1] [~ c#2] [~@24 b1@5 ~@18 e1]>",
  P2: `<
    [~ e1 ~ e1 ~ e1 ~ e1]
    [~ b1 ~ b1 ~ b1 ~ b1]
    [~ c#1 ~ c#1 ~ c#1 ~ c#1]
    [~@6 a1@4 ~@8 a1@4 ~@8 a1@4 ~@8 a1@4 ~ e1]
  >`,
  Y: `<
    [~@18 e1@3 ~@9 e1@3 ~@14 b1]
    [~@18 b1@3 ~@9 b1@3 ~@14 c#1]
    [~@18 c#1@3 ~@9 c#1@3 ~@14 a1]
    [~ ~ ~ a1 ~ a1 ~ ~]
  >`,
  H: `<
    [e1 e1@2 e1@2 e1 e1@2 e1@2 e1 e1@2 e1@2 e1, ~@47 d2]
    [~@6 d2@5 ~ d2@3 d2@5 ~ d2@5 ~ d2@3 d2@5 ~ d2@5 ~ d2@5 a1]
    [~@6 a1@3 a1@5 ~ a1@5 ~ a1@3 a1@5 ~ a1@5 ~ a1@3 a1@5 ~@3 b1]
    [~ b1@2 b1@2 ~ b1@2 b1 b1@2 b1@2 b1@2 ~]
  >`,
  C2: `<
    [~@18 e1@5 ~ e1@5 ~@4 e1@3 e1@5 ~ e1@5 d2]
    [~@3 d2@2 ~ d2 d2 ~@4 d2@2 d2@2]
    [~@9 a1@5 ~@4 a1@5 ~ a1@5 ~@4 a1@5 ~@4 a1@5 b1]
    [~@2 b1 b1 b1@2 b1@2 ~@3 b1@2 ~ b1 b1]
  >`,
  F: 'C',
  N: `<
    [~@6 e1@5 ~ e1@4 ~@2 e1@5 ~ e1@4 ~@2 e1@5 ~ e1@4 ~@2 e1@5 d1]
    [~@6 d1@5 ~ d1@4 ~@2 d1@5 ~ d1@4 ~@2 d1@5 ~ d1@4 ~@2 d1@5 a1]
    [~@6 a1@5 ~ a1@4 ~@2 a1@5 ~ a1@4 ~@2 a1@5 ~ a1@4 ~@2 a1@5 b1]
    [~ b1 b1 b1 b1 b1 b1 b1]
  >`,
  X: 'C2',
})).s("bassvi_palm").clip(1).decay(0.4).sustain(0).gain(level({menu: 0.316, drive: 1.05, final: 1.26, blend: 1.16}, {G: 0.3, N: 0.9, P: 0.6, Y: 0.55})).velocity("[1.15 1 0.9 1 1.15 1 1 1 1.15 1 1 1 1.15 1 1 1]").layer(x => x.n(0).pan(.05), x => x.n(1).pan(.95)).postgain(1)

ring: note(part({
  I: "<~!3 [~@47 e1]>",
  C: "<~ [~@24 d2@12 ~@11 a1] ~ [~ b1]>",
  G: "<[f#1@21 ~@26 a1] [~@47 c#2] [~@47 b1] ~>",
  H: 'I',
  C2: "<~ [~@24 d2@12 ~@11 a1] ~ [~@24 b1@9 ~@14 e1]>",
  F: 'C2',
  X: "<e1 [~@24 d2@12 ~@11 a1] ~ [~ b1]>",
})).s("bassvi_ring").clip(1).decay(3).sustain(0).gain(level({menu: 0.297, drive: 0.992, final: 1.18, blend: 1.09}, {G: 0.25})).layer(x => x.n(0).pan(.05), x => x.n(1).pan(.95)).postgain(1)

edge: note(part({
  A: "<~!2 [~ ~ ~ ~ ~ ~ ~ c#2] [~ ~ a1 ~ ~ ~ ~ a1]>",
  I: "<[~ e1 ~@7 e1 ~@4 e1 ~] [~ b1 ~@7 b1 ~@4 b1 ~] [~ c#2 ~@7 c#2 ~@4 c#2 ~] [~ ~ a1 ~ ~ ~ ~ a1]>",
  C: "<[~@9 e1 ~@6] [~ d2 ~@2 d2 ~@11] [~@4 a1 ~@4 a1 ~@2 a1 ~@3] [~@36 b1@3 ~@8 e2]>",
  M: "<~!3 [~@47 e1]>",
  M2: `<
    [~@9 e1@3 ~@6 e1@3 ~@3 e1@3 ~@6 e1@3 ~@6 e1@3 ~@2 b1]
    [~@9 b1@3 ~@6 b1@3 ~@3 b1@3 ~@6 b1@3 ~@6 b1@3 ~@2 c#1]
    [~@9 c#1@3 ~@6 c#1@3 ~@3 c#1@3 ~@6 c#1@3 ~@6 c#1@3 ~@2 a1]
    [~@3 a1 ~@2 a1 ~ a1 ~@2 a1 ~@2 a1 ~]
  >`,
  G: "<~!3 [~@47 e1, ~@47 e2]>",
  P2: 'M2',
  H: `<
    [e2@4 ~@14 e2@4 ~@2 e2@4 ~@2 e2@4 ~@13 f#2]
    [~@6 f#2@4 ~@2 f#2@4 ~@14 f#2@4 ~@2 f#2@4 ~@2 f#2@4 ~ f#2]
    [~@6 f#2@4 ~@14 f#2@4 ~@2 f#2@4 ~@2 f#2@4 ~@2 a1@3 ~@2 f#2]
    [~ ~ b1 f#2 f#2 ~ ~ b1]
  >`,
  F: `<
    [~@18 e2@4 ~@2 e2@4 ~@8 e2@4 ~@2 e2@4 ~ f#2, ~@9 e1 ~@6]
    [~@3 d2@3 ~@6 d2@3 ~@3 f#2@4 ~@2 f#2@4 ~@8 f#2@4 ~@2 f#2@4 ~ f#2]
    [~@12 a1@3 ~@3 f#2@4 ~@2 f#2@4 ~@8 a1@3 ~@3 f#2@4 ~ f#2, ~@9 a1 ~@6]
    [~@6 f#2@4 ~@2 f#2@4 ~@2 f#2@4 ~@2 f#2@4 ~@8 b1@3 ~@3 f#2@4 ~ e2]
  >`,
  N: "<[~ b1 ~ b1 ~ b1 ~ b1] [~ a1 ~ a1 ~ a1 ~ a1] [~ e2 ~ e2 ~ e2 ~ e2] [~ f#2 ~ f#2 ~ f#2 ~ f#2]>",
  X: `<
    [e2@4 ~@14 e2@4 ~@2 e2@4 ~@8 e2@4 ~@2 e2@4 ~ f#2, ~@9 e1 ~@6]
    [~@3 d2@3 ~@6 d2@3 ~@3 f#2@4 ~@2 f#2@4 ~@8 f#2@4 ~@2 f#2@4 ~ f#2]
    [~@12 a1@3 ~@3 f#2@4 ~@2 f#2@4 ~@8 a1@3 ~@3 f#2@4 ~ f#2, ~@9 a1 ~@6]
    [~ f#2 f#2 f#2 f#2 ~ b1 f#2]
  >`,
})).s("bassvi_palm").clip(1).decay(0.4).sustain(0).gain(level({menu: 0, drive: 0.07, final: 1.17, blend: 0.441}, {A: 1.3, C: 1.3, G: 0.75, I: 1.3, N: 0.9})).layer(x => x.n(0).pan(.05), x => x.n(1).pan(.95)).postgain(1)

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
})).s("synthbass").clip(1).lpf(1300).gain(level({menu: 0.066, drive: 0.105, final: 0.107, blend: 0.111}, {G: 0.3, K: 0.7, M: 0.7, N: 1.1, P: 0.7, Y: 0.7})).velocity("[1 1 1 1 1.2 1 1 1]*2").postgain(1)

drums: s(part({
  A: `<
    [~@9 powerkick ~@2 powersnare ~@5 powerkick ~@2 snare ~@2 powerkick ~@8 powerkick ~@2 powersnare ~@10 powerkick]
    [~@6 powerkick ~@5 powersnare ~@5 powerkick ~@2 snare ~@5 powerkick ~@2 powerkick ~@5 powersnare ~@5 powerkick ~@4 powerkick]
    [~@9 powerkick ~@2 powersnare ~@5 powerkick ~@2 snare ~@2 powerkick ~@5 powerkick ~@5 powersnare ~@2 powerkick ~@7 powerkick]
    [~@9 powerkick ~@2 powersnare ~@8 [powerkick,snare] ~@2 powerkick ~@8 powerkick ~@2 powersnare ~@5 powerkick ~@4 powerkick]
  >`,
  I: `<
    [~@9 powerkick ~@8 powerkick ~@2 snare ~@2 powersnare ~@5 powerkick ~@11 powerkick ~@4 powerkick]!2
    [~@3 powerkick ~@2 powerkick snare powersnare ~ powerkick ~@3 powerkick ~]
    [powerkick ~@17 powerkick ~@5 powersnare ~@5 powerkick ~@16 powerkick]
  >`,
  C: `<
    [~@12 [powerkick,powersnare] ~@8 snare ~@2 powerkick ~@11 [powerkick,powersnare] ~@10 powerkick]
    [~@4 [powerkick,powersnare] ~ powerkick snare powerkick ~@3 [powerkick,powersnare] ~ powerkick ~]
    [powerkick ~@11 [powerkick,powersnare] ~@8 snare ~@2 powerkick ~@11 [powerkick,powersnare] ~@10 powerkick]
    [~@12 [powerkick,powersnare] ~@5 powerkick ~@2 snare ~@2 powerkick ~@11 [powerkick,powersnare] ~@5 powerkick ~@4 powerkick]
  >`,
  P: `<
    [~@3 powerkick powersnare ~ powerkick snare powerkick ~@2 powerkick powersnare ~@3]
    [powerkick ~@5 powerkick ~@5 powersnare ~@5 powerkick ~@2 snare ~@5 powerkick ~@2 powerkick ~@5 powersnare ~@5 powerkick ~@4 powerkick]
    [~@9 powerkick ~@2 powersnare ~@5 powerkick ~@2 snare ~@2 powerkick ~@5 powerkick ~@5 powersnare ~@2 powerkick ~@7 powerkick]
    [~@3 powerkick powersnare ~@2 [powerkick,snare] powerkick ~@2 powerkick powersnare ~ powerkick ~]
  >`,
  M: `<
    [powerkick ~@8 powerkick ~@2 powersnare ~@5 powerkick ~@2 snare ~@2 powerkick ~@8 powerkick ~@2 powersnare ~@10 powerkick]
    [~@6 powerkick ~@5 powersnare ~@5 powerkick ~@2 snare ~@5 powerkick ~@2 powerkick ~@5 powersnare ~@5 powerkick ~@4 powerkick]
    [~@3 powerkick powersnare ~ powerkick snare powerkick ~ powerkick ~ powersnare powerkick ~@2]
    [powerkick ~@8 powerkick ~@2 powersnare ~@8 [snare,powerkick] ~@2 powerkick ~@8 powerkick ~@2 powersnare ~@5 powerkick ~@4 powerkick]
  >`,
  M2: `<
    [~@9 powerkick ~@2 powersnare ~@5 powerkick ~@2 snare ~@2 powerkick ~@8 powerkick ~@2 powersnare ~@10 powerkick]
    [~@6 powerkick ~@5 powersnare ~@5 powerkick ~@2 snare ~@5 powerkick ~@2 powerkick ~@5 powersnare ~@5 powerkick ~@4 powerkick]
    [~@3 powerkick powersnare ~ powerkick snare powerkick ~ powerkick ~ powersnare powerkick ~@2]
    [powerkick ~@8 powerkick ~@2 powersnare ~@8 [snare,powerkick] ~@2 powerkick ~@8 powerkick ~@2 powersnare ~@5 powerkick ~@4 powerkick]
  >`,
  K: `<
    [~@3 powerkick powersnare ~ powerkick snare powerkick ~@2 powerkick powersnare ~@3]
    [powerkick ~ powerkick ~ powersnare ~ powerkick snare ~ powerkick powerkick ~ powersnare ~ powerkick ~]
    [powerkick ~@8 powerkick ~@2 powersnare ~@5 powerkick ~@2 snare ~@2 powerkick ~@5 powerkick ~@5 powersnare ~@2 powerkick ~@7 powerkick]
    [~@9 powerkick ~@2 powersnare ~@8 [snare,powerkick] ~@2 powerkick ~@8 powerkick ~@2 powersnare ~@5 powerkick ~@4 powerkick]
  >`,
  U: `<
    [~@18 powerkick ~@5 powersnare ~@5 powerkick ~@16 powerkick]!3
    [~ ~ ~ powerkick powersnare powerkick ~ ~]
  >`,
  G: `<
    [powerkick ~@17 powerkick ~@5 powersnare ~@5 powerkick ~@16 powerkick]
    [~ ~ ~ powerkick powersnare powerkick ~ ~]
    [powerkick ~@17 powerkick ~@5 powersnare ~@5 powerkick ~@16 powerkick]
    [~@18 powerkick ~@5 powersnare ~@5 powerkick ~@16 powerkick]
  >`,
  P2: `<
    [~@3 powerkick powersnare ~ powerkick snare powerkick ~@2 powerkick powersnare ~@3]
    [powerkick ~@5 powerkick ~@5 powersnare ~@5 powerkick ~@2 snare ~@5 powerkick ~@2 powerkick ~@5 powersnare ~@5 powerkick ~@4 powerkick]
    [~@9 powerkick ~@2 powersnare ~@5 powerkick ~@2 snare ~@2 powerkick ~@5 powerkick ~@5 powersnare ~@2 powerkick ~@7 powerkick]
    [~@9 powerkick ~@2 powersnare ~@8 [snare,powerkick] ~@2 powerkick ~@8 powerkick ~@2 powersnare ~@5 powerkick ~@4 powerkick]
  >`,
  Y: `<
    [~@3 powerkick powersnare ~ powerkick snare powerkick ~@2 powerkick powersnare ~@3]
    [powerkick ~@5 powerkick ~@5 powersnare ~@5 powerkick ~@2 snare ~@5 powerkick ~@2 powerkick ~@5 powersnare ~@5 powerkick ~@4 powerkick]
    [~@9 powerkick ~@2 powersnare ~@5 powerkick ~@2 snare ~@2 powerkick ~@5 powerkick ~@5 powersnare ~@2 powerkick ~@7 powerkick]
    [~@3 powerkick powersnare ~@2 [snare,powerkick] powerkick ~@2 powerkick powersnare ~ powerkick ~]
  >`,
  H: 'M2',
  C2: `<
    [~@4 [powerkick,powersnare] ~@2 snare powerkick ~@3 [powerkick,powersnare] ~@3]
    [powerkick ~@3 [powerkick,powersnare] ~ powerkick snare powerkick ~@3 [powerkick,powersnare] ~ powerkick ~]
    [powerkick ~@11 [powerkick,powersnare] ~@8 snare ~@2 powerkick ~@11 [powerkick,powersnare] ~@10 powerkick]
    [~@12 [powerkick,powersnare] ~@5 powerkick ~@2 snare ~@2 powerkick ~@11 [powerkick,powersnare] ~@5 powerkick ~@4 powerkick]
  >`,
  F: 'C',
  N: `<
    [~@4 [powerkick,powersnare] ~@2 snare powerkick ~@3 [powerkick,powersnare] ~@3]
    [powerkick ~@11 [powerkick,powersnare] ~@5 powerkick ~@2 snare ~@2 powerkick ~@11 [powerkick,powersnare] ~@5 powerkick ~@4 powerkick]
    [~@12 [powerkick,powersnare] ~@8 snare ~@2 powerkick ~@11 [powerkick,powersnare] ~@10 powerkick]
    [~@12 [powerkick,powersnare] ~@5 powerkick ~@2 snare ~@2 powerkick ~@11 [powerkick,powersnare] ~@5 powerkick ~@4 powerkick]
  >`,
  X: `<
    [~@12 [powerkick,powersnare] ~@8 snare ~@2 powerkick ~@11 [powerkick,powersnare] ~@10 powerkick]
    [~@4 [powerkick,powersnare] ~ powerkick snare powerkick ~@3 [powerkick,powersnare] ~ powerkick ~]
    [powerkick ~@11 [powerkick,powersnare] ~@8 snare ~@2 powerkick ~@11 [powerkick,powersnare] ~@10 powerkick]
    [powerkick ~@3 [powerkick,powersnare] ~ powerkick snare powerkick ~@3 [powerkick,powersnare] ~ powerkick ~]
  >`,
})).gain(level({menu: 0.104, drive: 0.682, final: 0.758, blend: 0.722}, {C: 1.15, F: 1.15, N: 1.15, X: 1.15})).fmap(byDrum({powerkick: 1, powersnare: 1.19, snare: 0.25})).velocity("[1.3 1 1 1 1 1 1 1 1.15 1 1 1 1 1 1 1]").postgain(1)

cymbals: s(part({
  A: `<
    [~ halfhat hat halfhat hat halfhat hat halfhat]
    [hat halfhat hat halfhat hat halfhat hat halfhat]
    [hat ~@5 halfhat ~@5 hat ~@5 halfhat ~@5 hat ~@5 halfhat ~@5 hat ~@5 halfhat ~@4 hat]
    [~ halfhat hat halfhat hat halfhat hat halfhat]
  >`,
  I: `<
    [[hat,crash2] ~@5 hat ~@5 hat ~@5 hat ~@5 hat ~@5 hat ~@5 [hat,halfhat] ~@5 hat ~@4 hat]
    [~@6 hat ~@5 hat ~@5 hat ~@5 hat ~@5 hat ~@5 [halfhat,hat] ~@5 hat ~@4 hat]!2
    [~@6 hat ~@5 hat ~@5 hat ~@5 hat ~@5 hat ~@5 hat ~@5 hat ~@4 crash2]
  >`,
  C: `<
    [hat ~@5 halfhat ~@5 hat ~@5 halfhat ~@5 hat ~@5 halfhat ~@5 hat ~@5 halfhat ~@4 hat]
    [~@6 halfhat ~@5 hat ~@5 halfhat ~@5 hat ~@5 halfhat ~@5 hat ~@5 halfhat ~@4 hat]!2
    [~@6 halfhat ~@5 hat ~@5 halfhat ~@5 hat ~@5 halfhat ~@5 hat ~@5 halfhat ~@4 [crash2,hat]]
  >`,
  P: `<
    [~@6 halfhat ~@5 hat ~@5 halfhat ~@5 hat ~@5 halfhat ~@5 hat ~@5 halfhat ~@4 hat]!2
    [~ halfhat hat halfhat hat halfhat hat halfhat]
    [hat halfhat hat halfhat hat halfhat hat halfhat]
  >`,
  M: `<
    [[hat,crash2] halfhat hat halfhat hat halfhat hat halfhat]
    [hat ~@5 halfhat ~@5 hat ~@5 halfhat ~@5 hat ~@5 halfhat ~@5 hat ~@5 halfhat ~@4 hat]
    [~@6 halfhat ~@5 hat ~@5 halfhat ~@5 hat ~@5 halfhat ~@5 hat ~@5 halfhat ~@4 hat]
    [~@6 halfhat ~@5 hat ~@5 halfhat ~@5 hat ~@5 halfhat ~@5 hat ~@5 halfhat ~@4 [crash2,hat]]
  >`,
  M2: `<
    [~ halfhat hat halfhat hat halfhat hat halfhat]
    [hat ~@5 halfhat ~@5 hat ~@5 halfhat ~@5 hat ~@5 halfhat ~@5 hat ~@5 halfhat ~@4 hat]
    [~ halfhat hat halfhat hat halfhat hat halfhat]
    [hat halfhat hat halfhat hat halfhat hat halfhat]
  >`,
  K: `<
    [[crash2,hat] halfhat hat halfhat hat halfhat hat halfhat]
    [hat halfhat hat halfhat hat halfhat hat halfhat]!3
  >`,
  U: `<
    [[hat,crash2] ~@5 hat ~@5 hat ~@5 hat ~@5 hat ~@5 hat ~@5 hat ~@5 hat ~@4 hat]
    [~@6 hat ~@5 hat ~@5 hat ~@5 hat ~@5 hat ~@5 hat ~@5 hat ~@4 hat]!2
    [~ hat hat hat hat hat hat hat]
  >`,
  G: `<
    hat*8
    [hat ~@5 hat ~@5 hat ~@5 hat ~@5 hat ~@5 hat ~@5 hat ~@5 hat ~@4 hat]
    [~@6 hat ~@5 hat ~@5 hat ~@5 hat ~@5 hat ~@5 hat ~@5 hat ~@4 hat]
    [~@6 hat ~@5 hat ~@5 hat ~@5 hat ~@5 hat ~@5 hat ~@5 hat ~@4 [crash2,hat]]
  >`,
  P2: `<
    [~@6 halfhat ~@5 hat ~@5 halfhat ~@5 hat ~@5 halfhat ~@5 hat ~@5 halfhat ~@4 hat]!3
    [~@6 halfhat ~@5 hat ~@5 halfhat ~@5 hat ~@5 halfhat ~@5 hat ~@5 halfhat ~@4 [hat,crash2]]
  >`,
  Y: 'A',
  H: `<
    [crash2 halfhat hat halfhat hat halfhat hat halfhat]
    [hat ~@5 halfhat ~@5 hat ~@5 halfhat ~@5 hat ~@5 halfhat ~@5 hat ~@5 halfhat ~@4 hat]
    [~ halfhat hat halfhat hat halfhat hat halfhat]
    [hat ~@5 halfhat ~@5 hat ~@5 halfhat ~@5 hat ~@5 halfhat ~@5 hat ~@5 halfhat ~@4 hat]
  >`,
  C2: `<
    [crash2 ~@5 halfhat ~@5 hat ~@5 halfhat ~@5 hat ~@5 halfhat ~@5 hat ~@5 halfhat ~@4 hat]
    [~ halfhat hat halfhat hat halfhat hat halfhat]
    [hat ~@5 halfhat ~@5 hat ~@5 halfhat ~@5 hat ~@5 halfhat ~@5 hat ~@5 halfhat ~@4 hat]
    [~ halfhat hat halfhat hat halfhat hat halfhat]
  >`,
  F: `<
    [[hat,crash2] ~@5 halfhat ~@5 hat ~@5 halfhat ~@5 hat ~@5 halfhat ~@5 hat ~@5 halfhat ~@4 hat]
    [~@6 halfhat ~@5 hat ~@5 halfhat ~@5 hat ~@5 halfhat ~@5 hat ~@5 halfhat ~@4 hat]
    [~ halfhat hat halfhat hat halfhat hat halfhat]
    [hat ~@5 halfhat ~@5 hat ~@5 halfhat ~@5 hat ~@5 halfhat ~@5 hat ~@5 halfhat ~@4 [crash2,hat]]
  >`,
  N: `<
    [~ halfhat hat halfhat hat halfhat hat halfhat]
    [hat halfhat hat halfhat hat halfhat hat halfhat]
    [hat ~@5 halfhat ~@5 hat ~@5 halfhat ~@5 hat ~@5 halfhat ~@5 hat ~@5 halfhat ~@4 hat]
    [~@6 halfhat ~@5 hat ~@5 halfhat ~@5 hat ~@5 halfhat ~@5 hat ~@5 halfhat ~@4 [crash2,hat]]
  >`,
  X: `<
    [~@6 halfhat ~@5 hat ~@5 halfhat ~@5 hat ~@5 halfhat ~@5 hat ~@5 halfhat ~@4 hat]
    [~ halfhat hat halfhat hat halfhat hat halfhat]
    [hat halfhat hat halfhat hat halfhat hat halfhat]
    [[crash2,hat] halfhat hat halfhat hat halfhat hat halfhat]
  >`,
})).gain(level({menu: 0, drive: 0.062, final: 0.071, blend: 0.065}, {G: 1.45})).fmap(byDrum({crash2: 1.52, halfhat: 1.5, hat: 1})).pan(0.33).postgain(1)

blast: s(part({
  A: `<
    [~@2 ridebell ~ snare ~ ridebell ~@3 ridebell ~ snare ~ ridebell snare]!3
    [~@2 ridebell ~ snare ~ ridebell ~@3 ridebell ~ snare tomhi [tommid,ridebell] [tomlow,snare]]
  >`,
  I: `<
    [~ ridebell ~ ridebell snare ridebell ~ ridebell]!3
    [~@2 ridebell ~@3 ridebell ~ snare ~ ridebell ~@2 tomhi [tommid,ridebell] tomlow]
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
})).gain(level({menu: 0, drive: 0, final: 0.196, blend: 0.066})).fmap(byDrum({ridebell: 1, snare: 1.57, tomhi: 2.71, tomlow: 3.43, tommid: 3.06})).velocity("[1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 0.85]").pan(0.63).postgain(1)

air: s(part({
  A: "<subdrop ~!2 [~ ~ ~ ~ ~ swell168 ~ ~]>",
  I: "<~!3 [~ ~ ~ ~ ~ swell168 ~ ~]>",
  C: 'A',
  G: 'I',
  H: 'A',
  F: 'A',
  X: 'I',
})).gain(level({menu: 0.063, drive: 0.156, final: 0.2, blend: 0.177})).fmap(byDrum({subdrop: 1.98, swell168: 1})).pan(0.44).postgain(1)

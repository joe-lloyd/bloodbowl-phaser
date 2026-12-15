setcpm(168 / 4)
samples('./audio/strudel.json')
const PACK = 'project://folder/overtime/'
const overtime = await fetch(PACK + 'overtime.mjs')
  .then((res) => res.text())
  .then((code) => import(URL.createObjectURL(new Blob([code], {type: 'text/javascript'}))))
  .then((pack) => pack.register(globalThis, PACK))

const FORM = ['Tide', 'Raid', 'Hook', 'Chase', 'Hook', 'Quiet', 'Bid', 'Surge', 'Raid', 'Chase', 'Last', 'Coda']
const SCENES = {menu: [1, 0, 0], drive: [0.83, 0.72, 0], final: [0.76, 0.82, 0.92]}
const dynamics = ['menu', 'drive', 'drive', 'drive', 'drive', 'drive', 'drive', 'final', 'drive', 'drive', 'final', 'menu']
const part = (sections) => arrange(...FORM.map((name) => [4, sections[name] ?? (name === 'Coda' ? sections['Tide'] : silence) ?? silence]))
const BUS = {theme: 101, strings: 102, reply: 103, low: 104, guitar: 105, kit: 106, highs: 107, rush: 108, air: 109}
const bus = (orbit, kind, scale, weights, echo = 0) => ({orbit, kind, scale: [scale, .28], weights, echo, width: 1})
await overtime.mix({
  bpm: 168,
  buses: [
    bus(BUS.theme, 'solo', .64, [.57, .22, .11], 0.13),
    bus(BUS.strings, 'solo', .73, [.42, .07, 0], .22),
    bus(BUS.reply, 'solo', .54, [.19, .23, .29], .19),
    bus(BUS.low, 'bass', .63, [.42, .48, .09]),
    bus(BUS.guitar, 'guitar', .72, [.23, 1.07, .16]),
    bus(BUS.kit, 'drums', .49, [.09, .96, .08]),
    bus(BUS.highs, 'drums', .17, [.035, .21, .08]),
    bus(BUS.rush, 'drums', .32, [0, 0, .64]),
    bus(BUS.air, 'plain', .11, [.08, .13, .06]),
  ],
  feature: null,
  layers: [.46, .49, .55],
  final: .76,
  sections: dynamics.map((scene) => SCENES[scene]),
})
const pair = (x) => x.layer((y) => y.n(irand(3)).pan(.14), (y) => y.n(irand(3).add(1).mod(3)).pan(.86).nudge(.003))

concertina: note(part({
  Coda: "<[f#5@2 d5 b4 ~@2 f#4 b4] [a4 f#4 d4@2 ~@2 f#4 a4] [b4@3 g4 e4@2 ~@2] [f#4 a#4 c#5@2 ~@4]>",
  Tide: "<[b4@2 f#4 b4 d5@2 c#5 b4] [a4 f#4 d4 f#4 a4@2 ~@2] [g4 b4 e5@2 ~ d5 c#5 b4] [a#4@2 c#5 f#4 ~@2 f#4 a#4]>",
  Raid: "<[~ b4 ~ f#4 d5@2 ~ b4] [a4@2 ~ f#4 d4 ~ f#4 a4] [~ g4 b4 ~ e5 d5 ~ b4] [c#5 a#4 f#4 ~ ~ f#4 a#4 c#5]>",
  Hook: "<[d5@3 b4 g4@2 [a4 b4] d5] [f#5@2 e5 d5 a4@2 f#4 a4] [e5@3 c#5 a4 b4 c#5 e5] [d5 c#5 b4@2 f#4@2 ~@2]>",
  Chase: "<[e4 g4 b4 [c#5 d5] e5 b4 g4 e4] [f#4 b4 d5 f#5 d5 b4 f#4 d4] [g4 b4 d5 g5 f#5 e5 d5 b4] [a#4 c#5 f#5@2 ~@2 c#5 a#4]>",
  Quiet: "<[~@2 a4 f#4 d4@2 ~@2] [~@2 e4 a4 c#5@2 ~@2] [~ b4 g4 e4 ~ b4 g4 e4] [f#4@2 a#4@2 ~@4]>",
  Bid: "<[g4 b4 ~ d5] [a4 c#5 e5 ~] [b4 d5 f#5 d5 b4 f#4 d4 f#4] [a#4 c#5 f#5@2 ~@4]>",
  Surge: "<[b4 ~ ~ d5 ~ ~ f#5 ~] [~ f#4 ~ b4 d5 ~ ~ ~] [e5 ~ ~ b4 ~ ~ g4 ~] [f#4 a#4 ~ c#5 f#5@2 ~@2]>",
  Last: "<[d5 b4 g4 b4 d5@2 e5 f#5] [e5@2 c#5 a4 e4 a4 c#5 e5] [f#5@3 e5 d5@2 a4 f#4] [a#4 c#5 f#5 e5 c#5 a#4 ~@2]>",
})).s("concertina").clip(.91).release(.065).velocity("[1.09 0.88 1 0.95 1.04 0.9 1 0.94]").pan(.47).gain(2.84).orbit(BUS.theme).postgain(1)

answer: note(part({
  Tide: "<[~ f#4 ~ d4] [~ a4 ~ f#4] [~ b4 ~ g4] [~ c#5 ~ a#4]>",
  Raid: "<[b3 ~ d4 ~ ~ f#4 ~ d4] [d4 ~ f#4 ~ a4 ~ ~ f#4] [e4 ~ g4 ~ b4 ~ g4 ~] [f#4 ~ a#4 ~ c#5 ~ a#4 ~]>",
  Hook: "<[g4 ~ b4 ~ d5 ~ b4 ~] [f#4 ~ a4 ~ d5 ~ a4 ~] [e4 ~ a4 ~ c#5 ~ a4 ~] [d4 ~ f#4 b4 ~ f#4 d4 ~]>",
  Quiet: "<[d5 a4 f#4 d4] [c#5 a4 e4 c#4] [b4 g4 e4 b3] [a#4 c#5 f#5 ~]>",
  Surge: "<[~ b3 d4 ~ ~ f#4 ~ b4] [b4 ~ f#4 ~ d4 ~ b3 ~] [~ e4 g4 ~ ~ b4 ~ e5] [c#5 a#4 f#4 ~ ~ ~ a#4 c#5]>",
  Last: "<[b4 d5 g5 d5] [a4 c#5 e5 a5] [a4 d5 f#5 d5] [a#4 ~ c#5 ~]>",
})).s("ot_pizzicato").n(0).pan(.58).gain(0.68).orbit(BUS.reply).postgain(1)

picking: note(part({
  Tide: "<[b2 ~ f#2 b2 ~ f#2 d3 ~] [d3 ~ a2 d3 ~ a2 f#3 ~] [e3 ~ b2 e3 ~ b2 g3 ~] [f#2 ~ c#3 f#3 ~ c#3 bb3 ~]>",
  Hook: "<[~ d3 ~ g3 ~ b3 ~ g3] [~ a2 ~ d3 ~ f#3 ~ d3] [~ e3 ~ a3 ~ c#4 ~ a3] [~ f#2 ~ b2 ~ d3 ~ b2]>",
  Quiet: "<[d3 a2 f#3 d3 a2 f#2 d3 a2] [a2 e3 c#4 a3 e3 c#3 a2 e3] [e3 b2 g3 e3 b2 g2 e3 b2] [f#2 c#3 bb3 f#3 c#3 bb2 f#2 c#3]>",
  Bid: "<[g2 ~ b2 d3 ~ g3 b3 ~] [a2 ~ c#3 e3 ~ a3 c#4 ~] [b2 ~ d3 f#2 ~ b2 d3 ~] [f#2 ~ bb2 c#3 ~ f#3 bb3 ~]>",
  Last: "<[g2 d3 b3 d4] [a2 e3 c#4 e4] [d3 a2 f#3 a3] [f#2 c#3 bb3 c#4]>",
})).s("ot_clean").n(irand(3)).pan(.6).gain(0.72).orbit(BUS.strings).postgain(1)

chords: note(part({
  Tide: "<[b2,d3,f#3] [d3,f#3,a2] [e3,g3,b2] [f#3,bb2,c#3]>",
  Raid: "<[b2,d3,f#3] [d3,f#3,a2] [e3,g3,b2] [f#3,bb2,c#3]>",
  Hook: "<[g3,b2,d3] [d3,f#3,a2] [a2,c#3,e3] [b2,d3,f#3]>",
  Chase: "<[e3,g3,b2] [b2,d3,f#3] [g3,b2,d3] [f#3,bb2,c#3]>",
  Quiet: "<[d3,f#3,a2] [a2,c#3,e3] [e3,g3,b2] [f#3,bb2,c#3]>",
  Bid: "<[g3,b2,d3] [a2,c#3,e3] [b2,d3,f#3] [f#3,bb2,c#3]>",
  Surge: "<[b2,d3,f#3] [b2,d3,f#3] [e3,g3,b2] [f#3,bb2,c#3]>",
  Last: "<[g3,b2,d3] [a2,c#3,e3] [d3,f#3,a2] [f#3,bb2,c#3]>",
})).s("ot_pad").pan(.42).gain(0.18).orbit(BUS.strings).postgain(1)

air: s(part({
  Surge: "<subdrop ~ ~ ~>", Chase: "<subdrop ~ ~ ~>",
  Bid: "<~ ~ ~ [~ ~ ~ ~ ~ swell168 ~ ~]>",
})).gain(1.45).orbit(BUS.air).postgain(1)

slap: note(part({
  Raid: "<[b1 ~ ~ b1 ~ f#2 ~ ~] [d2 ~ ~ d2 ~ a2 ~ ~] [e2 ~ ~ e2 ~ b2 ~ ~] [f#2 ~ ~ f#2 ~ c#3 ~ ~]>",
  Chase: "<[e2 ~ b2 ~] [b1 ~ f#2 ~] [g2 ~ d3 ~] [f#2 ~ c#3 ~]>",
  Surge: "<[b1 ~ ~ b1 ~ ~ f#2 ~] [b1 ~ f#2 ~ b1 ~ ~ ~] [e2 ~ ~ e2 ~ ~ b2 ~] [f#2 ~ c#3 ~ ~ ~ f#2 ~]>",
})).s("ot_slap_fret").pan(.39).gain(0.85).orbit(BUS.low).postgain(1)

riff: pair(note(part({
  Raid: "<[~ b0 ~ b0 ~ ~ b0 ~ ~ b0 ~ b0 ~ ~ f#1 ~] [d1 ~ ~ d1 ~ a1 ~ ~ d1 ~ ~ d1 ~ ~ d1 ~] [~ e1 ~ e1 ~ ~ e1 ~ ~ e1 ~ e1 ~ ~ b1 ~] [f#1 ~ ~ f#1 ~ c#2 ~ ~ f#1 ~ ~ f#1 ~ ~ f#1 ~]>",
  Hook: "<[~ g1 ~ g1 ~ g1 ~ g1] [~ d1 ~ d1 ~ d1 ~ d1] [~ a1 ~ a1 ~ a1 ~ a1] [~ b0 ~ b0 ~ b0 ~ b0]>",
  Chase: "<[e1 ~ e1 e1 ~ b1 ~ e1 ~ e1 ~ e1 e1 ~ b1 ~] [b0 ~ b0 b0 ~ f#1 ~ b0 ~ b0 ~ b0 b0 ~ f#1 ~] [g1 ~ g1 g1 ~ d2 ~ g1 ~ g1 ~ g1 g1 ~ d2 ~] [f#1 ~ f#1 f#1 ~ c#2 ~ f#1 ~ f#1 ~ f#1 f#1 ~ c#2 ~]>",
  Bid: "<[~ g1 ~ g1] [~ a1 a1 a1] [b0 b0 b0 b0 b0 b0 b0 b0] [f#1 f#1 ~ ~]>",
  Surge: "<[b0 ~ ~ b0 ~ ~ b0 ~ ~ b0 ~ ~ b0 ~ ~ b0] [b0 ~ b0 ~ ~ b0 ~ ~ b0 b0 ~ ~ ~ ~ b0 ~] [e1 ~ ~ e1 ~ ~ e1 ~ ~ e1 ~ ~ e1 ~ ~ e1] [f#1 ~ f#1 ~ ~ f#1 ~ ~ f#1 f#1 ~ ~ ~ ~ f#1 ~]>",
  Last: "<[~ g1 ~ g1 ~ ~ g1 ~ ~ g1 ~ g1 ~ ~ d2 ~] [a1 ~ ~ a1 ~ e2 ~ ~ a1 ~ ~ a1 ~ ~ a1 ~] [~ d1 ~ d1 ~ ~ d1 ~ ~ d1 ~ d1 ~ ~ a1 ~] [f#1 ~ ~ f#1 ~ c#2 ~ ~ f#1 ~ ~ f#1 ~ ~ f#1 ~]>",
})).s("ot_palm").clip(.84).velocity("[1.13 0.91 0.98 0.86]*4")).gain(1.22).orbit(BUS.guitar).postgain(1)

ring: pair(note(part({
  Hook: "<[g1@2 ~@6] [d1@2 ~@6] [a1@2 ~@6] [b0@2 ~@6]>",
  Chase: "<[e1 ~ ~ ~] [b0 ~ ~ ~] [g1 ~ ~ ~] [f#1 ~ ~ ~]>",
  Surge: "<[~ ~ ~ f#1] [~ ~ ~ f#1] [~ ~ ~ b1] [~ ~ ~ c#2]>",
  Last: "<[g1 ~ d2 ~] [a1 ~ e2 ~] [d1 ~ a1 ~] [f#1 ~ c#2 ~]>",
})).s("ot_ring")).gain(1.05).orbit(BUS.guitar).postgain(1)

bass: note(part({
  Tide: "<[b0@3 f#1 b0@3 f#1] [d1@3 a1 d1@3 a1] [e1@3 b1 e1@3 b1] [f#1@3 c#2 f#1@3 c#2]>",
  Raid: "<[b0@3 b0@2 f#1@3 b0@3 b0@3 f#1@2] [d1@3 d1@2 a1@3 d1@3 d1@3 a1@2] [e1@3 e1@2 b1@3 e1@3 e1@3 b1@2] [f#1@3 f#1@2 c#2@3 f#1@3 f#1@3 c#2@2]>",
  Hook: "<[g1 d2 g1 d2] [d1 a1 d1 a1] [a1 e2 a1 e2] [b0 f#1 b0 f#1]>",
  Chase: "<[e1@3 e1@2 b1@3 e1@3 e1@3 b1@2] [b0@3 b0@2 f#1@3 b0@3 b0@3 f#1@2] [g1@3 g1@2 d2@3 g1@3 g1@3 d2@2] [f#1@3 f#1@2 c#2@3 f#1@3 f#1@3 c#2@2]>",
  Quiet: "<[d1@3 ~ a1@2 d1@2] [a1@3 ~ e2@2 a1@2] [e1@3 ~ b1@2 e1@2] [f#1@3 ~ c#2@2 f#1@2]>",
  Bid: "<[g1@3 g1@3 d2@2] [a1@3 a1@3 e2@2] [b0@3 b0@3 f#1@2] [f#1@3 f#1@3 c#2@2]>",
  Surge: "<[b0@3 b0@2 f#1@3 b0@3 b0@3 f#1@2] [b0@3 b0@2 f#1@3 b0@3 b0@3 f#1@2] [e1@3 e1@2 b1@3 e1@3 e1@3 b1@2] [f#1@3 f#1@2 c#2@3 f#1@3 f#1@3 c#2@2]>",
  Last: "<[g1 g1 d2 g1] [a1 a1 e2 a1] [d1 d1 a1 d1] [f#1 f#1 c#2 f#1]>",
})).s("ot_bass").clip(.95).gain(0.94).orbit(BUS.low).postgain(1)

drums: s(part({
  Tide: "ot_kick ~ ~ ot_rimsnare ~ ~ ot_rimsnare ~",
  Raid: "<[ot_kick ~ ~ ot_kick ot_snare ~ ot_kick ~ ~ ot_kick ~ ot_kick ot_snare ~ ot_kick ~] [ot_kick ~ ~ ot_kick ot_snare ot_kick ~ ~ ot_kick ~ ~ ot_kick ot_snare ~ ot_kick ~]>",
  Hook: "ot_kick ~ ot_snare ot_kick ot_kick ~ ot_snare ~",
  Chase: "ot_kick ~ ot_kick ot_kick ot_snare ot_kick ~ ot_kick ~ ot_kick ~ ot_kick ot_snare ~ ot_kick ~",
  Quiet: "ot_kick ~ ~ ot_rimsnare ~ ~ ot_rimsnare ~",
  Bid: "<[ot_kick ~ ~ ot_snare ~ ~ ot_kick ~] [ot_kick ~ ot_snare ~ ot_kick ~ ot_snare ~] [ot_kick ot_snare ot_kick ot_snare ot_kick ot_snare ot_kick ot_snare] [ot_snare*4 ot_tommid*4 ot_tomlow*2 ~]>",
  Surge: "<[ot_kick ~ ~ ot_kick ~ ~ ot_kick ~ ot_snare ot_kick ~ ~ ot_kick ~ ~ ot_kick] [ot_kick ~ ot_kick ~ ~ ot_kick ~ ~ ot_snare ot_kick ~ ~ ~ ~ ot_kick ~]>",
  Last: "<[ot_kick ~ ~ ot_kick ot_snare ~ ot_kick ~ ~ ot_kick ~ ot_kick ot_snare ~ ot_kick ~] [ot_kick ~ ~ ot_kick ot_snare ot_kick ~ ~ ot_kick ~ ~ ot_kick ot_snare ~ ot_kick ~]>",
})).velocity("[1 0.78 0.92 0.8]*4").gain(0.84).orbit(BUS.kit).postgain(1)

cymbals: s(part({
  Tide: "~ ot_hat ~ ot_hat",
  Raid: "ot_hat ot_hat ot_halfhat ot_hat ot_hat ot_hat ot_halfhat ot_hat",
  Hook: "ot_bell ot_hat ot_halfhat ot_hat",
  Chase: "ot_crash ot_hat ot_bell ot_hat ot_halfhat ot_hat ot_bell ot_hat",
  Quiet: "ot_hat ~ ot_halfhat ~", Bid: "ot_hat*8",
  Surge: "ot_china ~ ot_hat ~",
  Last: "ot_crash ot_hat ot_halfhat ot_hat ot_bell ot_hat ot_halfhat ot_hat",
})).velocity("[1 0.78 0.92 0.8]*4").pan(.61).gain(0.17).orbit(BUS.highs).postgain(1)

pressure: s(part({
  Tide: "~ ot_tommid ~ ot_tomhi",
  Raid: "~ ot_kick ~ ot_tomhi ~ ot_kick ~ ot_tommid",
  Hook: "~ ot_tomhi ot_kick ~ ~ ot_tommid ot_kick ~",
  Chase: "~ ot_kick ~ ot_tomhi ~ ot_kick ~ ot_tomhi ~ ot_kick ~ ot_tommid ~ ot_kick ~ ot_tomlow",
  Quiet: "ot_tomlow ~ ~ ot_tommid",
  Bid: "<~ [ot_tomlow ot_tommid ot_tomlow ot_tommid] ot_tomhi*8 [ot_tomhi*4 ot_tommid*4 ot_tomlow ~]>",
  Surge: "ot_tomlow ~ ~ ot_tommid ~ ~ ot_tomhi ~",
  Last: "ot_kick ~ ot_tomhi ~ ot_kick ~ ot_tommid ot_tomlow",
})).velocity("[1 0.78 0.92 0.8]*4").gain(0.69).orbit(BUS.rush).postgain(1)

scene: s('ot_scene').n(arrange(...FORM.map((name, i) => [4, pure(i)])))

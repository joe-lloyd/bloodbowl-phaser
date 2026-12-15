setcpm(132 / 4)
samples('./audio/strudel.json')
const PACK = 'project://folder/overtime/'
const overtime = await fetch(PACK + 'overtime.mjs')
  .then((res) => res.text())
  .then((code) => import(URL.createObjectURL(new Blob([code], {type: 'text/javascript'}))))
  .then((pack) => pack.register(globalThis, PACK))

const FORM = ['Bell', 'Press', 'Tongs', 'Spark', 'Fire', 'Embers', 'Cast', 'Heat', 'Break', 'Quench', 'Fire', 'Last']
const SCENES = {menu: [1, 0, 0], drive: [0.83, 0.72, 0], final: [0.76, 0.82, 0.92]}
const dynamics = ['menu', 'drive', 'drive', 'drive', 'final', 'menu', 'drive', 'drive', 'final', 'final', 'final', 'final']
const variation = {Tongs: 'Press', Cast: 'Press', Quench: 'Break'}
const part = (sections) => arrange(...FORM.map((name) => [4, sections[name] ?? sections[variation[name]] ?? silence]))
const BUS = {theme: 101, strings: 102, reply: 103, low: 104, guitar: 105, kit: 106, highs: 107, rush: 108, air: 109}
const bus = (orbit, kind, scale, weights, echo = 0) => ({orbit, kind, scale: [scale, .28], weights, echo, width: 1})
await overtime.mix({
  bpm: 132,
  buses: [
    bus(BUS.theme, 'solo', .64, [.57, .32, .19], 0.12),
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

dulcimer: note(part({
  Tongs: "<[~@4 c5 g4 eb4 c4] [~@4 g4 c5 db5 c5] [~@2 ab4 db5 f5 ab5 f5 db5] [eb5@2 db5 c5 [g4 c5] ~@3]>",
  Cast: "<[c4 g4 ~ eb4 ~ g4 db5 c5] [c5@3 ~ eb5 ~ db5 c5] [ab4 db5 f5 ab5 [g5 f5] eb5 db5 ab4] [g4 ~ c5@2 ~@4]>",
  Quench: "<[~@2 c4 c5 ~@4] [~@2 eb4 eb5 ~@4] [~@2 g4 g5 ~ c5 g5 eb5] [db5 f5 ab5 db6 ~@4]>",
  Bell: "<[c4 c5 ~ ~ ~ g4 c5 ~ ~ ~ eb5 ~ c5 ~ db5 ~] [c5@2 g4 ~ ~ eb4 g4 ~] [db4 ab4 db5 f5 ~ eb5 db5 ab4] [c5@3 g4 ~@2 db5 c5]>",
  Press: "<[c5 g4 ~ eb4 ~ g4 db5 c5] [~@2 c5 g4 ~@2 db5 c5] [ab4 db5 f5@2 eb5 db5 ab4 f4] [g4 c5@2 ~ eb5 db5 c5 ~]>",
  Spark: "<[eb5 ab5 g5 eb5 c5@2 ~@2] [f5 eb5 db5 ab4 f4 ab4 db5 f5] [g5 eb5 c5 g4 eb4 c4 g4 c5] [b4 d5 g5 ab5 g5 d5 b4 ~]>",
  Fire: "<[c5 g5 c6 g5 eb5@2 db5 c5] [ab4 c5 eb5 ab5 g5 eb5 c5 ~] [bb4 eb5 g5 bb5 g5 f5 eb5 bb4] [db5 f5 ab5@2 f5 eb5 db5 ~]>",
  Embers: "<[~ c5 f5 c5 ~ ab4 ~ f4] [~ f4 ab4 db5 ~ ~ f5 ~] [eb5@2 c5 ab4 ~ eb4 ~ c4] [d4 g4 b4 d5 g5@2 ~@2]>",
  Heat: "<[c4 ~ c5 ~] [db4 ab4 db5 ab4] [c4 g4 c5 g4 eb5 g4 c5 g4] [g4 b4 d5 g5 ~@4]>",
  Break: "<[~ ~ ~ c5 ~ ~ db5 c5] [~ ~ g4 ~ ~ ~ ~ ~] [~ ~ ~ eb5 ~ ~ db5 c5] [db5 ab4 f4 db4 ~@4]>",
  Last: "<[c5 c6 g5 eb5 ~ c5 db5 c5] [ab4 c5 eb5 g5 ab5@2 eb5 c5] [db5 f5 ab5 db6 ab5 f5 eb5 db5] [g4 b4 d5 g5 ab5 g5 db5 b4]>",
})).s("ot_dulcimer").velocity("[1.09 0.88 1 0.95 1.04 0.9 1 0.94]").pan(.47).gain(1.1).orbit(BUS.theme).postgain(1)

answer: note(part({
  Tongs: "<[c3@2 g3 eb3 ~@4] [g3@2 c4 eb4 ~@4] [db4@2 ab3 ~@5] [c4@2 ~@6]>",
  Cast: "<~ ~ ~ [~ ~ g3 b3]>",
  Quench: "<[c3@2 ~@6] [eb3@2 ~@6] [g3@2 ~@6] [db4@2 ~@6]>",
  Press: "<[~ ~ ~ c4] [~ g4 eb4 ~] [~ ~ ~ db4] [g4@2 ~ ~]>",
  Spark: "<[ab4@3 ~ eb4@4] [db4@3 ~ ab4@4] [c5@4 g4@3 ~] [g4@3 ab4 g4@2 ~@2]>",
  Fire: "<[c5@3 g4 eb4@3 ~] [ab4@3 g4 eb4@2 c4@2] [eb4@2 g4 bb4 eb5@3 ~] [db5@3 ab4 f4@2 ~@2]>",
  Break: "<[c4 ~ ~ ~] [~ ~ g3@2] [c4 ~ ~ ~] [db4 c4 ~ ~]>",
  Last: "<[c5@2 g4 eb4] [ab4 ~ eb4 ~] [f4 ab4 db5@2] [b4@3 ~]>",
})).s("ot_horns").n(0).pan(.58).gain(0.68).orbit(BUS.reply).postgain(1)

picking: note(part({
  Bell: "<[c3 ~ ~ g2 ~ c3 ~ ~] [c3 ~ ~ g2 ~ c3 ~ ~] [c#3 ~ ~ ab2 ~ c#3 ~ ~] [c3 ~ ~ g2 ~ c3 ~ ~]>",
  Embers: "<[f3 c3 ab3 c4 ab3 f3 c3 ab2] [c#3 ab2 f3 ab3 f3 c#3 ab2 f3] [ab2 eb3 c4 eb4 c4 ab3 eb3 c3] [g2 d3 b3 d4 b3 g3 d3 b2]>",
  Spark: "<[ab2 ~ c3 eb3 ~ c4 ab3 ~] [c#3 ~ f3 ab2 ~ f3 c#3 ~] [c3 ~ eb3 g2 ~ eb3 c3 ~] [g2 ~ b2 d3 ~ b3 g3 ~]>",
  Fire: "<[c3 g2 c3 g3] [ab2 eb3 ab3 eb4] [eb3 bb2 eb3 bb3] [c#3 ab2 c#3 ab3]>",
})).s("ot_clean").n(irand(3)).pan(.6).gain(0.72).orbit(BUS.strings).postgain(1)

chords: note(part({
  Bell: "<[c3,eb3,g3] [c3,eb3,g3] [c#3,f3,ab3] [c3,eb3,g3]>",
  Press: "<[c3,eb3,g3] [c3,eb3,g3] [c#3,f3,ab3] [c3,eb3,g3]>",
  Spark: "<[ab3,c3,eb3] [c#3,f3,ab3] [c3,eb3,g3] [g3,b2,d3]>",
  Fire: "<[c3,eb3,g3] [ab3,c3,eb3] [eb3,g3,bb2] [c#3,f3,ab3]>",
  Embers: "<[f3,ab3,c3] [c#3,f3,ab3] [ab3,c3,eb3] [g3,b2,d3]>",
  Heat: "<[c3,eb3,g3] [c#3,f3,ab3] [c3,eb3,g3] [g3,b2,d3]>",
  Break: "<[c3,eb3,g3] [c3,eb3,g3] [c3,eb3,g3] [c#3,f3,ab3]>",
  Last: "<[c3,eb3,g3] [ab3,c3,eb3] [c#3,f3,ab3] [g3,b2,d3]>",
})).s("ot_pad").pan(.42).gain(0.18).orbit(BUS.strings).postgain(1)

air: s(part({
  Quench: "<~ ~ ~ [~ ~ ~ ~ ~ swell132 ~ ~]>",
  Tongs: "~",
  Press: "<subdrop ~ ~ ~>", Break: "<subdrop ~ ~ ~>",
  Heat: "<~ ~ ~ [~ ~ ~ ~ ~ swell132 ~ ~]>", Spark: "<~ ~ ~ [~ ~ ~ ~ ~ swell132 ~ ~]>",
})).gain(1.45).orbit(BUS.air).postgain(1)

anvil: s(part({
  Tongs: "<[~ ~ anvil ~] [~ ~ anvil ~] [anvil ~ ~ anvil] [~ ~ anvil ~]>",
  Cast: "<[anvil ~ ~ ~] [~ ~ ~ anvil] [anvil ~ ~ ~] [~ ~ anvil anvil]>",
  Quench: "<[anvil ~ ~ ~] [anvil ~ ~ ~] [anvil ~ anvil ~] [anvil anvil ~ ~]>",
  Bell: "<[anvil ~ ~ ~] [~ ~ anvil ~] [anvil ~ anvil ~] [~ ~ ~ anvil]>",
  Press: "anvil ~ ~ ~ ~ anvil ~ ~ ~ ~ anvil ~ ~ ~ ~ ~",
  Fire: "anvil ~ ~ ~",
  Heat: "<[anvil ~ ~ ~] [anvil ~ anvil ~] anvil*4 [anvil anvil ~ ~]>",
  Break: "<[anvil ~ ~ ~] [~ ~ ~ anvil]>", Last: "anvil ~ anvil ~",
})).gain(2.45).orbit(BUS.air).postgain(1)

riff: pair(note(part({
  Quench: "<[c1 c1 ~@6] [c1 c1 ~@6] [c1 c1 ~@2 c1 ~ c1 ~] [c#1*4 ~@3]>",
  Press: "<[c1 c1 ~ ~ ~ c1 c1 ~ ~ ~ c1 ~ c1 ~ c#1 ~] [c1 c1 ~ ~ ~ c1 c1 ~ ~ ~ c1 ~ c#1 c1 ~ ~] [c#1 c#1 ~ ~ ~ c#1 c#1 ~ ~ ~ c#1 ~ c#1 ~ d1 ~] [c1 c1 ~ ~ ~ c1 c1 ~ ~ ~ c1 ~ c#1 c1 ~ ~]>",
  Spark: "<[ab1 ~ ~ ab1 ab1 ~ ab1 ~] [c#1 ~ ~ c#1 c#1 ~ c#1 ~] [c1 ~ ~ c1 c1 ~ c1 ~] [g1 ~ ~ g1 g1 ~ g1 ~]>",
  Fire: "<[c1 ~ c1 c1 ~ c1 ~ ~ c1 ~ c1 c1 ~ g1 ~ ~] [ab1 ~ ab1 ab1 ~ ab1 ~ ~ ab1 ~ ab1 ab1 ~ eb2 ~ ~] [eb1 ~ eb1 eb1 ~ eb1 ~ ~ eb1 ~ eb1 eb1 ~ bb1 ~ ~] [c#1 ~ c#1 c#1 ~ c#1 ~ ~ c#1 ~ c#1 c#1 ~ ab1 ~ ~]>",
  Heat: "<[c1 ~ ~ ~ c1 ~ ~ ~] [c#1 ~ c#1 ~ c#1 ~ c#1 ~] [c1 c1 c1 c1 c1 c1 c1 c1] [g1 g1 g1 g1 ~ ~ ~ ~]>",
  Break: "<[c1 c1 ~ ~ ~ ~ ~ c1 ~ ~ c1 c1 ~ ~ ~ ~] [c1 ~ ~ ~ ~ c#1 c1 ~ ~ ~ ~ ~ c1 ~ ~ ~] [c1 c1 ~ ~ ~ ~ ~ c1 ~ ~ c1 c1 ~ ~ ~ ~] [c#1 ~ ~ ~ ~ d1 c#1 ~ ~ ~ ~ ~ c#1 ~ ~ ~]>",
  Last: "<[c1 ~ c1 c1 ~ c1 ~ ~ c1 ~ c1 c1 ~ c#1 c1 ~] [ab1 ~ ab1 ab1 ~ ab1 ~ ~ ab1 ~ ab1 ab1 ~ a1 ab1 ~] [c#1 ~ c#1 c#1 ~ c#1 ~ ~ c#1 ~ c#1 c#1 ~ d1 c#1 ~] [g1 ~ g1 g1 ~ g1 ~ ~ g1 ~ g1 g1 ~ ab1 g1 ~]>",
})).s("ot_palm").clip(.84).velocity("[1.13 0.91 0.98 0.86]*4")).gain(1.22).orbit(BUS.guitar).postgain(1)

ring: pair(note(part({
  Quench: "~",
  Bell: "<[c1@2 ~@6] [c1@2 ~@6] [c#1@2 ~@6] [c1@2 ~@6]>",
  Spark: "<[ab1@3 ~@5] [c#1@3 ~@5] [c1@3 ~@5] [g1@3 ~@5]>",
  Fire: "<[c1@3 ~@5] [ab1@3 ~@5] [eb1@3 ~@5] [c#1@3 ~@5]>",
  Break: "<[~ ~ ~ ~ c1 ~ ~ ~] [~ ~ ~ ~ c1 ~ ~ ~] [~ ~ ~ ~ c1 ~ ~ ~] [~ ~ ~ ~ c#1 ~ ~ ~]>",
  Last: "<[c1 ~ ~ g1] [ab1 ~ ~ eb2] [c#1 ~ ~ ab1] [g1 ~ ~ d2]>",
})).s("ot_ring")).gain(1.05).orbit(BUS.guitar).postgain(1)

bass: note(part({
  Quench: "<[c1@2 ~@6] [c1@2 ~@6] [c1@2 ~@2 c1 ~ c1 ~] [c#1@2 ~@2]>",
  Bell: "<[c1 ~ ~ ~] [c1 ~ ~ ~] [c#1 ~ ~ ~] [c1 ~ ~ ~]>",
  Press: "<[c1@2 ~@3 c1@2 ~@3 c1@2 c1 c#1 c1 ~] [c1@2 ~@3 c1@2 ~@3 c1@2 c1 c#1 c1 ~] [c#1@2 ~@3 c#1@2 ~@3 c#1@2 c#1 d1 c#1 ~] [c1@2 ~@3 c1@2 ~@3 c1@2 c1 c#1 c1 ~]>",
  Spark: "<[ab1@3 ab1 eb2@2 ab1@2] [c#1@3 c#1 ab1@2 c#1@2] [c1@3 c1 g1@2 c1@2] [g1@3 g1 d2@2 g1@2]>",
  Fire: "<[c1@3 c1 c1@2 g1@2] [ab1@3 ab1 ab1@2 eb2@2] [eb1@3 eb1 eb1@2 bb1@2] [c#1@3 c#1 c#1@2 ab1@2]>",
  Embers: "<[f1@3 ~ c2@2 ~@2] [c#1@3 ~ ab1@2 ~@2] [ab1@3 ~ eb2@2 ~@2] [g1@3 ~ d2@2 ~@2]>",
  Heat: "<[c1@3 c1@3 c1@2] [c#1@3 c#1@3 c#1@2] [c1@3 c1@3 c1@2] [g1@3 g1@3 g1@2]>",
  Break: "<[c1@2 ~@5 c1 c1@2 c1@2 ~@4] [c1@3 ~@2 c#1 c1@2 ~@4 c1@2 ~@2] [c1@2 ~@5 c1 c1@2 c1@2 ~@4] [c#1@3 ~@2 d1 c#1@2 ~@4 c#1@2 ~@2]>",
  Last: "<[c1 c1@2 g1 c1@3 ~] [ab1 ab1@2 eb2 ab1@3 ~] [c#1 c#1@2 ab1 c#1@3 ~] [g1 g1@2 d2 g1@3 ~]>",
})).s("ot_bass").clip(.95).gain(0.94).orbit(BUS.low).postgain(1)

drums: s(part({
  Quench: "<[ot_kick ot_kick ~ ~ ot_snare ~ ~ ~] [ot_kick ot_kick ~ ~ ot_snare ~ ~ ~] [ot_kick ot_kick ~ ~ ot_snare ~ ot_tommid ot_tomlow] [ot_kick*4 ot_snare*4 ~ ~]>",
  Bell: "ot_kick ~ ~ ~",
  Press: "<[ot_kick ot_kick ~ ~ ~ ot_kick ot_kick ~ ot_snare ~ ot_kick ~ ot_kick ~ ot_kick ~] [ot_kick ot_kick ~ ~ ~ ot_kick ot_kick ~ ot_snare ~ ot_kick ~ ot_kick ot_kick ~ ~]>",
  Spark: "ot_kick ~ ~ ot_kick ot_snare ~ ot_kick ~ ot_kick ot_kick ~ ~ ot_snare ~ ot_kick ~",
  Fire: "ot_kick ~ ot_kick ot_kick ot_snare ot_kick ~ ~ ot_kick ~ ot_kick ot_kick ot_snare ot_kick ~ ~",
  Embers: "~ ~ ot_rimsnare ~",
  Heat: "<[ot_kick ~ ~ ot_snare ~ ~ ot_kick ~] [ot_kick ~ ot_snare ~ ot_kick ~ ot_snare ~] [ot_kick ot_snare ot_kick ot_snare ot_kick ot_snare ot_kick ot_snare] [ot_snare*4 ot_tommid*4 ot_tomlow*2 ~]>",
  Break: "<[ot_kick ot_kick ~ ~ ~ ~ ~ ot_kick ot_snare ~ ot_kick ot_kick ~ ~ ~ ~] [ot_kick ~ ~ ~ ~ ot_kick ot_kick ~ ot_snare ~ ~ ~ ot_kick ~ ~ ~]>",
  Last: "<[ot_kick ot_kick ~ ~ ~ ot_kick ot_kick ~ ot_snare ~ ot_kick ~ ot_kick ~ ot_kick ~] [ot_kick ot_kick ~ ~ ~ ot_kick ot_kick ~ ot_snare ~ ot_kick ~ ot_kick ot_kick ~ ~]>",
})).velocity("[1 0.78 0.92 0.8]*4").gain(0.84).orbit(BUS.kit).postgain(1)

cymbals: s(part({
  Quench: "<[ot_china ~ ~ ~] [ot_china ~ ~ ~] [ot_china ~ ot_halfhat ~] [ot_china ~ ~ ~]>",
  Bell: "~ ~ ot_hat ~",
  Press: "ot_china ~ ot_hat ~ ot_halfhat ~ ot_hat ~",
  Spark: "ot_halfhat ot_hat ot_halfhat ot_hat",
  Fire: "ot_crash ot_hat ot_bell ot_hat ot_halfhat ot_hat ot_bell ot_hat",
  Embers: "~ ot_hat ~ ~", Heat: "ot_hat*8",
  Break: "ot_china ~ ~ ~", Last: "ot_crash ot_halfhat ot_china ot_halfhat",
})).velocity("[1 0.78 0.92 0.8]*4").pan(.61).gain(0.17).orbit(BUS.highs).postgain(1)

pressure: s(part({
  Quench: "<~ ~ [~ ~ ~ ot_tomhi] [ot_tomlow ot_tommid ~ ~]>",
  Bell: "~ ~ ot_tomlow ~", Press: "~ ~ ot_tomlow ~ ~ ot_kick ~ ot_tomhi",
  Spark: "~ ot_tomhi ~ ot_kick ~ ot_tommid ot_tomlow ~",
  Fire: "~ ot_kick ~ ~ ot_kick ~ ot_kick ot_kick ~ ot_kick ~ ~ ot_kick ~ ot_tomhi ot_tommid",
  Embers: "ot_tomlow ~ ~ ~",
  Heat: "<~ [ot_tomlow ot_tommid ot_tomlow ot_tommid] ot_tomhi*8 [ot_tomlow*8 ~]>",
  Break: "ot_tomlow ~ ~ ot_tomhi ~ ot_tomlow ~ ot_tommid",
  Last: "ot_kick ~ ot_kick ot_kick ~ ot_kick ot_kick ~ ot_kick ot_kick ~ ot_kick ot_snare ~ ot_tommid ot_tomlow",
})).velocity("[1 0.78 0.92 0.8]*4").gain(0.69).orbit(BUS.rush).postgain(1)

scene: s('ot_scene').n(arrange(...FORM.map((name, i) => [4, pure(i)])))

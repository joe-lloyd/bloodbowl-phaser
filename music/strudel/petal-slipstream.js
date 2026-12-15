setcpm(144 / 4)
samples('./audio/strudel.json')
const PACK = 'project://folder/overtime/'
const overtime = await fetch(PACK + 'overtime.mjs')
  .then((res) => res.text())
  .then((code) => import(URL.createObjectURL(new Blob([code], {type: 'text/javascript'}))))
  .then((pack) => pack.register(globalThis, PACK))

const FORM = ['Silver', 'Run', 'Cross', 'Arch', 'Sky', 'Echo', 'Run', 'Shade', 'Dew', 'Thread', 'Pull', 'Drop', 'Arch', 'Sky', 'Gold', 'Home']
const SCENES = {menu: [1, 0, 0], drive: [0.83, 0.72, 0], final: [0.76, 0.82, 0.92]}
const dynamics = ['menu', 'drive', 'drive', 'drive', 'final', 'final', 'drive', 'drive', 'menu', 'drive', 'drive', 'final', 'drive', 'final', 'final', 'menu']
const part = (sections) => arrange(...FORM.map((name) => [4, sections[name] ?? silence]))
const BUS = {theme: 101, strings: 102, reply: 103, low: 104, guitar: 105, kit: 106, highs: 107, rush: 108, air: 109}
const bus = (orbit, kind, scale, weights, echo = 0) => ({orbit, kind, scale: [scale, .28], weights, echo, width: 1})
await overtime.mix({
  bpm: 144,
  buses: [
    bus(BUS.theme, 'solo', .64, [.63, .37, .24], .17),
    bus(BUS.strings, 'solo', .73, [.35, .08, .03], .22),
    bus(BUS.reply, 'solo', .54, [.22, .18, .16], .19),
    bus(BUS.low, 'bass', .63, [.42, .48, .09]),
    bus(BUS.guitar, 'guitar', .72, [.15, 1.03, .15]),
    bus(BUS.kit, 'drums', .49, [.12, .95, .09]),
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

harp: note(part({
  Silver: "<[a4 d5 f5@3 e5 [d5 a4] ~] [g4 c5 e5@3 d5 c5 ~] [[g4 b4] d5 g5@3 e5 d5 b4] [a4@2 [f4 a4] d5@3 ~@2]>",
  Run: "<[~@3 d5@2 a4 ~@2] [~ d5 f5@2 ~ e5 d5 ~] [~@3 c5@2 g4 ~@2] [b4 d5 ~ g5@2 [e5 d5] b4 ~]>",
  Cross: "<[a4 d5 f5@3 e5 [d5 a4] ~] [g4 c5 e5@3 ~@3] [b4 d5 g5@3 a5 b5 ~] [a5@3 g5 ~ [e5 d5] b4 a4]>",
  Arch: "<[f4 bb4 d5@2 [c5 d5] f5@2 ~] [g4 c5 e5@2 [d5 e5] g5@2 ~] [a4 d5 f5 a5 ~@2 c6 a5] [e5@2 c#5 a4 ~@4]>",
  Sky: "<[a4 c5 f5@3 [e5 d5] c5 ~] [g4 c5 e5@3 d5 [c5 g4] ~] [b4 d5 g5@3 [a5 g5] e5 d5] [[d4 a4] d5 [f5 a5] d6@3 ~@2]>",
  Echo: "<[a4 c5 f5@3 [e5 d5] c5 ~] [g4 c5 e5@3 d5 c5 e5] [g5@2 b5@2 a5 g5 e5 d5] [c#5@3 e5 a4@2 ~@2]>",
  Shade: "<[~@4 a4 d5 f5 ~] [~@4 g4 c5 e5 ~] [~@3 b4 d5 g5@2 ~] [f5@2 e5 d5 ~@4]>",
  Dew: "<[[bb3 d4] f4 a4@3 ~ f4 d4] [c4 [f4 a4] c5@3 ~@3] [[c4 g4] c5 e5@3 [d5 c5] g4 e4] [f4 a4 d5@2 ~@2 a3 c4]>",
  Thread: "<[[d4 f4 a4 bb4] d5@2 ~ f4 a4 bb4 d5] [[c4 f4 a4 c5] f5@2 ~ a4 c5 f5 a5] [[d4 g4 b4 d5] g5@3 [b4 d5 g5 b5] d6@2 ~] [a5@2 [e5 c#5] a4 [e4 a4 c#5 e5] a5@2 ~]>",
  Pull: "<[a4 d5 f5 ~ a4 d5 f5 ~] [g4 c5 e5 ~ g4 c5 e5 ~] [f4 bb4 d5 f5 bb5 f5 d5 bb4] [a4 [c#5 e5] a5 ~@5]>",
  Drop: "<[~@5 [d5 a4] f4 ~] [~@5 [d5 a4] d4 ~] [~@5 [c5 g4] e4 ~] [~@4 b4 d5 g5 b5]>",
  Gold: "<[a4 c5 f5 a5 c6@2 a5 f5] [g4 c5 e5 g5 c6@2 g5 e5] [b4 d5 g5 b5 d6@2 b5 g5] [[d4 a4] d5 [f5 a5] d6@3 ~@2]>",
  Home: "<[f5@2 d5 bb4 ~ a4 f4 d4] [e4 g4 c5 e5 ~ g4 c5 e5] [a4 d5 f5@3 e5 [d5 a4] ~] [d5@2 a4 f4 ~@3 a3]>",
})).s("petalharp").release(.38).velocity("[1.03 0.83 1.12 0.91 0.97 1 0.89 0.95]").pan(.45).gain(1.94).orbit(BUS.theme).postgain(1)

leftHand: note(part({
  Silver: "<[d3 ~ a3 ~ ~ f4 ~ a3] [c3 ~ g3 ~ ~ e4 ~ g3] [g3 ~ d4 ~ ~ b3 ~ d4] [d3 ~ a3 [d4 f4] ~ a3 ~ ~]>",
  Run: "<[d3 a3 d4 ~ ~ a3 f4 ~] [d3 ~ d4 a3 ~ ~ a3 d4] [c3 g3 c4 ~ ~ g3 e4 ~] [g3 ~ d4 b3 ~ ~ d4 g4]>",
  Arch: "<[bb3 f4 d4 f4] [c4 g4 e4 g4] [d4 a4 f4 a4] [a3 e4 ~ ~]>",
  Dew: "<[bb3 d4 f4 d4 a4 f4 d4 f4] [f3 a3 c4 a3 f4 c4 a3 c4] [c3 e3 g3 c4 e4 c4 g3 e3] [d3 a3 f4 d4 ~ a3 ~ ~]>",
  Thread: "<[bb3 ~ f4 ~ ~ d4 ~ f4] [f3 ~ c4 ~ ~ a3 ~ c4] [g3 ~ d4 ~ ~ b3 ~ d4] [a3 ~ e4 ~ ~ ~ ~ ~]>",
  Home: "<[bb3 ~ f4 d4] [c4 ~ g4 e4] [d3 ~ a3 ~] [f3 d3 ~ ~]>",
})).s("petalharp").pan(.64).release(.31).gain(1.07).orbit(BUS.strings).postgain(1)

bow: note(part({
  Silver: "<~ ~ [b3@3 d4] [f4@2 ~@2]>",
  Cross: "<[a3@3 f4] [g4@3 e4] [d4@3 b3] [b4@3 a4]>",
  Arch: "<[bb3@3 f4] [c4@3 g4] [d4@3 a4] [a3@2 ~@2]>",
  Sky: "<[f4@2 a4@2] [g4@2 e4@2] [d4@2 b3@2] [f4@3 ~]>",
  Echo: "<[f4@3 a4] [g4@3 c5] [b4@2 g4@2] [a4@3 ~]>",
  Dew: "<[d4@3 ~] [c4@3 ~] [g3@3 ~] [a3@3 ~]>",
  Gold: "<[a4@2 c5@2] [g4@2 c5@2] [b4@2 d5@2] [a4@3 ~]>",
})).s("ot_guest0").pan(.38).gain(0.58).orbit(BUS.strings).postgain(1)

leadGuitar: note(part({
  Run: "<[d4@2 a4 ~@5] [a3 ~@3 d4 ~@3] [c4@2 g4 ~@5] [~@4 b3 d4 ~@2]>",
  Cross: "<~ [~@4 g4 e4 c4 g4] ~ ~>",
  Sky: "<[~@3 c5 a4@2 ~@2] [~@3 c5 g4@2 ~@2] [~@3 d5 b4@2 ~@2] [a4@2 f4@2 d4@2 ~@2]>",
  Shade: "<[a4 d5 f5@2 ~@4] [g4 c5 e5@2 ~@4] [g4 b4 d5 ~@5] [~@4 a4 f4 d4 ~]>",
  Drop: "<[d4 d4 ~@6] [d4 d4 ~@6] [c4 c4 ~@6] [b3@2 ~@6]>",
  Gold: "<[a4 c5 f5@3 e5 d5 c5] [g4 c5 e5@3 d5 c5 g4] [b4 d5 g5@3 e5 d5 b4] [a4@3 d5@3 ~@2]>",
})).s("ot_lead").n(irand(2)).pan(.56).gain(0.76).orbit(BUS.reply).postgain(1)

air: s(part({
  Sky: "<subdrop ~ ~ ~>",
  Drop: "<subdrop ~ ~ ~>",
  Arch: "<~ ~ ~ [~ ~ ~ ~ ~ swell150 ~ ~]>",
  Pull: "<~ ~ ~ [~ ~ ~ ~ ~ swell150 ~ ~]>",
})).gain(1.32).orbit(BUS.air).postgain(1)

chugs: pair(note(part({
  Run: "<[d1 d1 ~ ~ ~ a1 ~ d1 ~ ~ d1 ~ ~ d2 ~ ~] [d1 d1 ~ ~ ~ d1 ~ a1 ~ d1 d1 ~ ~ ~ ~ ~] [c1 c1 ~ ~ ~ g1 ~ c1 ~ ~ c1 ~ ~ c2 ~ ~] [g1 g1 ~ ~ ~ g1 ~ d2 ~ g1 g1 ~ ~ ~ ~ ~]>",
  Cross: "<[d1 ~ ~ a1 d1 ~ ~ d1] [c1 ~ ~ g1 c1 ~ ~ c1] [g1 ~ ~ d2 g1 ~ ~ g1] [g1 ~ ~ d2 g1 ~ ~ g1]>",
  Arch: "<[bb1 bb1 ~ ~ bb1 ~ ~ ~] [c1 c1 ~ ~ c1 c1 ~ ~] [d1 d1 ~ d1 d1 ~ d1 ~] [a1 a1 a1 ~ ~ ~ ~ ~]>",
  Sky: "<[f1 ~ ~ f1 ~ ~ c2 ~ ~ f1 ~ f1 ~ ~ c2 ~] [c1 ~ ~ c1 ~ c1 c1 ~ ~ g1 ~ ~ c1 ~ ~ ~] [g1 ~ ~ g1 ~ ~ d2 ~ ~ g1 ~ g1 ~ ~ d2 ~] [d1 ~ ~ d1 ~ d1 d1 ~ ~ a1 ~ ~ d1 ~ ~ ~]>",
  Echo: "<[f1 ~ f1 f1 ~ ~ c2 ~] [c1 ~ c1 c1 ~ ~ g1 ~] [g1 ~ g1 g1 ~ ~ d2 ~] [a1 ~ a1 a1 ~ ~ e2 ~]>",
  Thread: "<~ ~ [g1 ~ g1 ~] [a1 ~ ~ ~]>",
  Pull: "<[d1 ~ ~ ~ d1 ~ ~ ~] [c1 ~ c1 ~ c1 ~ c1 ~] [bb1 bb1 ~ bb1 bb1 ~ bb1 ~] [a1 a1 a1 ~ ~ ~ ~ ~]>",
  Drop: "<[d1 d1 ~ ~ ~ d1 ~ ~ ~ d1 ~ ~ a1 ~ ~ ~] [d1 d1 ~ ~ ~ d1 ~ ~ d1 ~ d1 d1 ~ ~ ~ ~] [c1 c1 ~ ~ ~ c1 ~ ~ ~ c1 ~ ~ g1 ~ ~ ~] [g1 g1 ~ ~ ~ g1 ~ ~ g1 ~ g1 g1 ~ ~ ~ ~]>",
  Gold: "<[f1 ~ ~ f1 ~ ~ c2 ~ ~ f1 ~ f1 ~ ~ c2 ~] [c1 ~ ~ c1 ~ c1 c1 ~ ~ g1 ~ ~ c1 ~ ~ ~] [g1 ~ ~ g1 ~ ~ d2 ~ ~ g1 ~ g1 ~ ~ d2 ~] [d1 ~ ~ d1 ~ d1 d1 ~ ~ a1 ~ ~ d1 ~ ~ ~]>",
})).s("ot_palm").clip(.78).velocity("[1.09 0.87 0.96 0.85]*4")).gain(1.25).orbit(BUS.guitar).postgain(1)

openStrings: pair(note(part({
  Cross: "<[d1@2 ~@6] [c1@2 ~@6] [g1@2 ~@6] [g1@2 ~@6]>",
  Arch: "<[bb1@3 ~@5] [c1@3 ~@5] [d1 ~ a1 ~] [a1 ~ ~ ~]>",
  Sky: "<[f1@3 ~@5] [c1@3 ~@5] [g1@3 ~@5] [d1@3 ~@5]>",
  Echo: "<[f1@2 ~@2 c2@2 ~@2] [c1@2 ~@2 g1@2 ~@2] [g1@2 ~@2 d2@2 ~@2] [a1@2 ~@2 e2@2 ~@2]>",
  Shade: "<[d1@2 ~@6] [c1@2 ~@6] [g1@2 ~@6] [d1@2 ~@6]>",
  Drop: "<[~ ~ ~ ~ d1 ~ ~ ~] [~ ~ ~ ~ d1 ~ ~ ~] [~ ~ ~ ~ c1 ~ ~ ~] [~ ~ ~ ~ g1 ~ ~ ~]>",
  Gold: "<[f1 ~ c2 ~] [c1 ~ g1 ~] [g1 ~ d2 ~] [d1 ~ a1 ~]>",
  Home: "<[bb1 ~ ~ ~] [c1 ~ ~ ~] [d1 ~ ~ ~] ~>",
})).s("ot_ring")).gain(0.93).orbit(BUS.guitar).postgain(1)

bass: note(part({
  Silver: "<[d1@4 ~@4] [c1@4 ~@4] [g1@4 ~@4] [d1 ~ ~ ~]>",
  Run: "<[d1@5 a1@2 d1@3 d1@3 d2@3] [d1@5 a1@2 d1@3 d1@3 d2@3] [c1@5 g1@2 c1@3 c1@3 c2@3] [g1@5 d2@2 g1@3 g1@3 g2@3]>",
  Cross: "<[d1@3 a1 d1@3 d1] [c1@3 g1 c1@3 c1] [g1@3 d2 g1@3 g1] [g1@3 d2 g1@3 g1]>",
  Arch: "<[bb1@3 f2 bb1@2 f2@2] [c1@3 g1 c1@2 g1@2] [d1 a1 d1 a1] [a1 ~ ~ ~]>",
  Sky: "<[f1@3 c2@3 f1@2] [c1@3 g1@3 c1@2] [g1@3 d2@3 g1@2] [d1@3 a1@3 d1@2]>",
  Echo: "<[f1@2 c2 f1@3 c2@2] [c1@2 g1 c1@3 g1@2] [g1@2 d2 g1@3 d2@2] [a1@2 e2 a1@3 e2@2]>",
  Shade: "<[d1@3 ~@5] [c1@3 ~@5] [g1@3 ~@5] [d1@3 ~@5]>",
  Dew: "<[bb1@6 ~@2] [f1@6 ~@2] [c1@6 ~@2] [d1@6 ~@2]>",
  Thread: "<[bb1@3 ~@5] [f1@3 ~@5] [g1 d2 g1 d2] [a1@3 ~]>",
  Pull: "<[d1@3 a1 d1@3 a1] [c1 g1 c1 g1] [bb1 bb1 bb1 bb1] [a1 ~ ~ ~]>",
  Drop: "<[d1 d1@4 d1@3 d1@4 a1@2 ~@2] [d1 d1@4 d1@3 d1@4 a1@2 ~@2] [c1 c1@4 c1@3 c1@4 g1@2 ~@2] [g1 g1@4 g1@3 g1@4 d2@2 ~@2]>",
  Gold: "<[f1@3 c2 f1@2 f1 c2] [c1@3 g1 c1@2 c1 g1] [g1@3 d2 g1@2 g1 d2] [d1@3 a1 d1@2 d1 a1]>",
  Home: "<[bb1 ~ f2 ~] [c1 ~ g1 ~] [d1@2 ~ ~] ~>",
})).s("ot_bass").clip(.92).gain(0.94).orbit(BUS.low).postgain(1)

kit: s(part({
  Silver: "<~ ~ [~ ~ ~ ot_rimsnare] [~ ~ ot_tomlow ot_tommid]>",
  Run: "<[ot_kick ot_kick ~ ~ ~ ot_kick ~ ot_kick ot_snare ~ ot_kick ~ ~ ot_kick ~ ~] [ot_kick ot_kick ~ ~ ~ ot_kick ~ ot_kick ot_snare ot_kick ot_kick ~ ~ ~ ~ ~]>",
  Cross: "ot_kick ~ ~ ot_kick ot_snare ~ ~ ot_kick",
  Arch: "<[ot_kick ot_kick ~ ~ ot_snare ~ ~ ~] [ot_kick ot_kick ~ ~ ot_snare ot_kick ~ ~] [ot_kick ot_kick ~ ot_snare ot_kick ~ ot_snare ~] [ot_snare*3 ot_tomlow ~ ~]>",
  Sky: "<[ot_kick ~ ~ ot_kick ot_snare ~ ot_kick ~ ~ ot_kick ~ ot_kick ot_snare ~ ot_kick ~] [ot_kick ~ ~ ot_kick ot_snare ot_kick ot_kick ~ ~ ot_kick ~ ~ ot_snare ~ ~ ~]>",
  Echo: "ot_kick ~ ot_kick ot_kick ot_snare ~ ot_kick ~ ot_kick ~ ot_kick ~ ot_snare ot_kick ~ ~",
  Shade: "<[ot_kick ~ ~ ot_rimsnare] [ot_kick ~ ~ ot_rimsnare] [ot_kick ~ ~ ot_rimsnare] [~ ot_tommid ot_tomlow ~]>",
  Dew: "<~ [~ ~ ~ ot_rimsnare] ~ [~ ~ ot_tomlow ~]>",
  Thread: "<~ [~ ~ ot_rimsnare ~] [ot_kick ~ ot_snare ~] [ot_kick ot_snare ot_tomhi ot_tomlow]>",
  Pull: "<[ot_kick ~ ~ ~ ot_kick ~ ~ ~] [ot_kick ~ ot_snare ~ ot_kick ~ ot_snare ~] [ot_kick ot_kick ~ ot_snare ot_kick ~ ot_snare ~] [ot_snare*3 ~ ~ ~]>",
  Drop: "<[ot_kick ot_kick ~ ~ ~ ot_kick ~ ~ ot_snare ot_kick ~ ~ ot_kick ~ ~ ~] [ot_kick ot_kick ~ ~ ~ ot_kick ~ ~ ot_snare ~ ot_kick ot_kick ~ ~ ~ ~]>",
  Gold: "<[ot_kick ~ ~ ot_kick ot_snare ~ ot_kick ~ ~ ot_kick ~ ot_kick ot_snare ~ ot_kick ~] [ot_kick ~ ~ ot_kick ot_snare ot_kick ot_kick ~ ~ ot_kick ~ ~ ot_snare ~ ~ ~]>",
  Home: "<[ot_kick ~ ot_snare ~] [ot_kick ~ ot_rimsnare ~] [ot_kick ~ ~ ~] ~>",
})).velocity("[1 0.78 0.92 0.82]*4").gain(0.84).orbit(BUS.kit).postgain(1)

metal: s(part({
  Run: "ot_halfhat ~ ot_hat ~ ot_hat ot_hat ot_halfhat ~",
  Cross: "ot_halfhat ot_hat ot_hat ot_hat ot_halfhat ot_hat ot_hat ot_hat",
  Arch: "<ot_hat*8 ot_halfhat*8 ot_hat*8 [ot_crash ~ ~ ~]>",
  Sky: "ot_crash ot_hat ot_ride ot_hat ot_halfhat ot_hat ot_ride ot_hat",
  Echo: "ot_crash ot_hat ot_bell ot_hat ot_halfhat ot_hat ot_halfhat ot_hat",
  Shade: "~ ot_hat ~ ot_hat",
  Thread: "<~ ~ ot_hat*8 ot_halfhat*4>",
  Pull: "<ot_hat*4 ot_hat*8 ot_halfhat*8 [ot_crash ~ ~ ~]>",
  Drop: "ot_china ~ ~ ~ ot_china ~ ~ ~",
  Gold: "ot_crash ot_hat ot_ride ot_hat ot_halfhat ot_hat ot_ride ot_hat",
  Home: "<[ot_crash ~ ~ ~] ~ ~ ~>",
})).velocity("[1 0.78 0.92 0.82]*4").pan(.62).gain(0.17).orbit(BUS.highs).postgain(1)

pressure: s(part({
  Run: "~ ~ ~ ~ ~ ot_kick ot_tommid ~",
  Cross: "~ ot_kick ~ ot_tomhi ~ ot_kick ~ ot_tommid",
  Arch: "<~ ~ [~ ot_tomhi ~ ot_tomlow] ~>",
  Sky: "~ ot_kick ~ ot_tomhi ~ ot_kick ~ ot_tommid",
  Echo: "~ ot_kick ~ ~ ot_kick ~ ot_tomhi ot_tommid",
  Pull: "<~ ~ [~ ot_tommid ~ ot_tomhi] [ot_tomlow ~ ~ ~]>",
  Drop: "~ ~ ~ ~ ~ ~ ot_tomhi ~ ~ ~ ~ ot_tomlow ~ ~ ~ ~",
  Gold: "<[~ ot_kick ~ ot_kick ~ ot_kick ~ ot_kick] [~ ot_kick ~ ot_kick ~ ot_tomhi ot_tommid ot_tomlow]>",
})).velocity("[1 0.78 0.92 0.82]*4").pan(.44).gain(0.62).orbit(BUS.rush).postgain(1)

scene: s('ot_scene').n(arrange(...FORM.map((name, i) => [4, pure(i)])))

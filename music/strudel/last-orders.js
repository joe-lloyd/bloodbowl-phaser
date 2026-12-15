setcpm(132 / 4)
samples('./audio/strudel.json')
const PACK = 'project://folder/overtime/'
const overtime = await fetch(PACK + 'overtime.mjs')
  .then((res) => res.text())
  .then((code) => import(URL.createObjectURL(new Blob([code], {type: 'text/javascript'}))))
  .then((pack) => pack.register(globalThis, PACK))

const FORM = ['Lantern', 'Strut', 'Bar', 'Double', 'Race', 'Hush', 'Piano', 'Chase', 'Rise', 'Encore', 'Last', 'Coda']
const SCENES = {menu: [1, 0, 0], drive: [0.83, 0.72, 0], final: [0.76, 0.82, 0.92]}
const dynamics = ['menu', 'drive', 'drive', 'drive', 'final', 'menu', 'drive', 'drive', 'drive', 'final', 'final', 'menu']
const variation = {Coda: 'Lantern', Double: 'Strut', Piano: 'Bar', Encore: 'Race'}
const part = (sections) => arrange(...FORM.map((name) => [4, sections[name] ?? sections[variation[name]] ?? silence]))
const BUS = {theme: 101, strings: 102, reply: 103, low: 104, guitar: 105, kit: 106, highs: 107, rush: 108, air: 109}
const bus = (orbit, kind, scale, weights, echo = 0) => ({orbit, kind, scale: [scale, .28], weights, echo, width: 1})
await overtime.mix({
  bpm: 132,
  buses: [
    bus(BUS.theme, 'solo', .64, [.57, .32, .17], 0.12),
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

sax: note(part({
  Double: "<[d4@2 f4 ~@2 g4 ab4 a4@4 ~] [~@6 g4@2 bb4 d5@2 c5] [a4@3 ~@2 f4 d4@2 f4 g4@2 ab4] [a4@5 ~@7]>",
  Piano: "<~ [~@8 d4 g4@3] ~ [~@6 a3@2 c4 c#4@3]>",
  Encore: "<[a4@3 d5@2 c5 a4@2 f4 g4@2 a4] [c5@3 a4@2 f4 c4@3 ~@2 f4] [g4@2 bb4 d5@2 f5 e5@2 d5 bb4@2 g4] [a4@2 c#5 e5@3 ~@6]>",
  Coda: "<[a4@3 f4@2 d4 ~@6] [~@2 bb3 d4@2 g4 ~@6] [d4@3 f4@2 a4 c5@2 a4 f4@2 d4] [e4@3 c#4@2 a3 ~@6]>",
  Lantern: "<[~@2 a3 d4@2 f4 g4@2 ab4 a4@3] [bb4@3 a4@2 g4 d4@3 ~@3] [~@2 f4 a4@2 c5 a4@2 g4 f4@3] [e4@3 c#4@2 e4 a3@3 ~@3]>",
  Strut: "<[d4@2 f4 ~@2 g4 ab4 a4@4 ~] [g4@2 d4 bb3@3 ~@2 d4 g4@2 a4] [c5@2 a4 ~@2 f4 g4@2 f4 d4@3] [c#4@2 e4 a4@3 ~@3 a3 c4 c#4]>",
  Bar: "<[d5@3 c5@2 bb4 f4@2 d4 ~@3] [g4@2 bb4 d5@2 c5 bb4@3 ~@3] [a4@2 f4 d4@2 c4 d4@2 f4 g4@2 ab4] [a4@3 ~@2 e4 c#4@3 ~@3]>",
  Race: "<[a4@3 d5@2 c5 a4@2 f4 g4@2 a4] [c5@3 a4@2 f4 c4@3 ~@2 f4] [bb4@2 g4 d4@2 g4 bb4@2 c5 d5@3] [c#5@3 a4@2 e4 a4@3 ~@3]>",
  Hush: "<[~@5 g3 bb3@2 d4 f4@3] [e4@2 d4 ~@3 ~@6] [~@2 f4 d4@2 bb3 f3@3 ~@3] [~@5 a3 c#4@2 e4 g4@3]>",
  Chase: "<[~@6 f4@2 a4 c5@2 a4] [~@6 g4@2 e4 c4@2 g3] [~@6 bb3@2 d4 g4@2 bb4] [~@6 a4@2 g4 e4@2 c#4]>",
  Last: "<[d5@3 c5@2 a4 f4@2 g4 ab4@2 a4] [bb4@3 d5@2 c5 bb4@2 g4 d4@3] [f4@2 bb4 d5@2 f5 d5@3 c5@2 bb4] [a4@2 e4 c#4@3 ~@6]>",
})).s("ot_guest1").velocity("[1.09 0.88 1 0.95 1.04 0.9 1 0.94]").pan(.47).gain(0.87).orbit(BUS.theme).postgain(1)

answer: note(part({
  Double: "<~ ~ ~ [~@6 e5@2 c#5 a4@2 g4]>",
  Encore: "<[~@6 a4@2 f4 d4@3] [~@6 c5@2 a4 f4@3] ~ [~@6 e4@2 a4 c#5@3]>",
  Strut: "<[~ ~ ~ ~ f5 d5] [~ ~ d5 bb4 ~ ~] [~ ~ ~ ~ a4 f4] [e4 ~ ~ c#5 a4 ~]>",
  Race: "<[d4 ~ a4 f4 ~ a4] [c5 ~ a4 c5 ~ f4] [d5 ~ g4 bb4 ~ g4] [c#5 ~ a4 e4 ~ ~]>",
  Chase: "<[f5 e5 c5 a4 g4 f4 ~@6] [g4 c5 e5 g5 e5 c5 ~@6] [d5 bb4 g4 d4 g4 bb4 ~@6] [e4 g4 a4 c#5 e5 c#5 ~@6]>",
  Rise: "<[bb4 d5 f5 d5] [bb4 g4 d5 bb4] [a4 c#5 e5 g5 a5 g5] [e5 c#5 a4 ~]>",
  Last: "<[~ a4 f4 ~ a4 d5] [~ bb4 g4 ~ bb4 d5] [~ f4 bb4 ~ d5 f5] [e5 c#5 a4 ~ ~ ~]>",
})).s("ot_lead").n(0).pan(.58).gain(0.68).orbit(BUS.reply).postgain(1)

picking: note(part({
  Lantern: "<[d3 ~ a2 f3 ~ ~ d3 ~ a2 f3 ~ ~] [g2 ~ d3 bb3 ~ ~ g3 ~ d3 bb3 ~ ~] [d3 ~ a2 f3 ~ ~ d3 ~ a2 f3 ~ ~] [a2 ~ e3 c#4 ~ ~ a3 ~ e3 c#4 ~ ~]>",
  Strut: "<[~ ~ a2 f3 ~ ~ ~ ~ a2 d3 ~ ~] [~ ~ d3 bb3 ~ ~ ~ ~ d3 g3 ~ ~] [~ ~ a2 f3 ~ ~ ~ ~ a2 d3 ~ ~] [~ ~ e3 c#4 ~ ~ ~ ~ e3 a3 ~ ~]>",
  Hush: "<[g2 ~ d3 bb3 ~ g3 d3 ~ bb2 g2 ~ ~] [d3 ~ a2 f3 ~ d3 a2 ~ f3 d3 ~ ~] [bb2 ~ f3 d4 ~ bb3 f3 ~ d3 bb2 ~ ~] [a2 ~ e3 c#4 ~ a3 e3 ~ c#3 a2 ~ ~]>",
  Rise: "<[bb2 d3 f3 bb3 d4 f4] [g2 bb2 d3 g3 bb3 d4] [a2 c#3 e3 a3 c#4 e4] [a2 c#3 e3 a3 c#4 e4]>",
})).s("ot_clean").n(irand(3)).pan(.6).gain(0.72).orbit(BUS.strings).postgain(1)

chords: note(part({
  Lantern: "<[d3,f3,a2] [g3,bb2,d3] [d3,f3,a2] [a2,c#3,e3]>",
  Strut: "<[d3,f3,a2] [g3,bb2,d3] [d3,f3,a2] [a2,c#3,e3]>",
  Bar: "<[bb2,d3,f3] [g3,bb2,d3] [d3,f3,a2] [a2,c#3,e3]>",
  Race: "<[d3,f3,a2] [f3,a2,c3] [g3,bb2,d3] [a2,c#3,e3]>",
  Hush: "<[g3,bb2,d3] [d3,f3,a2] [bb2,d3,f3] [a2,c#3,e3]>",
  Chase: "<[f3,a2,c3] [c3,e3,g3] [g3,bb2,d3] [a2,c#3,e3]>",
  Rise: "<[bb2,d3,f3] [g3,bb2,d3] [a2,c#3,e3] [a2,c#3,e3]>",
  Last: "<[d3,f3,a2] [g3,bb2,d3] [bb2,d3,f3] [a2,c#3,e3]>",
})).s("ot_pad").pan(.42).gain(0.18).orbit(BUS.strings).postgain(1)

air: s(part({
  Race: "<subdrop ~ ~ ~>", Rise: "<~ ~ ~ [~ ~ ~ ~ ~ swell132 ~ ~]>",
})).gain(1.45).orbit(BUS.air).postgain(1)

piano: note(part({
  Double: "<[~@6 [d4,f4]@2 ~ [f4,a4]@2 ~] [bb3@2 d4 f4@2 g4 ~@6] [~@9 [d4,f4]@2 ~] [~@6 e4@2 c#4 a3@2 g3]>",
  Piano: "<[bb3@2 d4 f4@3 a4@2 g4 f4@2 d4] [g3@2 bb3 d4@2 g4 f4@2 ~@4] [f4@2 a4 c5@2 a4 ab4@2 g4 f4@2 d4] [[g3,c#4]@2 e4 a4@3 ~@6]>",
  Encore: "<[[f4,a4]@2 ~ ~@3 [a3,d4]@2 ~ ~@3] [[a3,c4]@2 ~ ~@3 [c4,f4]@2 ~ ~@3] [[bb3,d4]@2 ~ ~@3 [d4,g4]@2 ~ ~@3] [[c#4,g4]@3 ~@9]>",
  Lantern: "<[~ [f4,a4] ~ ~ [d4,f4] ~] [~ [bb3,d4] ~ ~ [d4,g4] ~] [~ [a3,d4] ~ ~ [f4,a4] ~] [~ [g3,c#4] ~ ~ [c#4,e4] ~]>",
  Bar: "<[[bb3,d4] ~ f4 ~ d4 ~] [[g3,bb3] ~ d4 ~ g4 ~] [[d4,f4] ~ a4 ~ d4 ~] [[a3,c#4] ~ e4 ~ g4 ~]>",
  Hush: "<[g3 bb3 d4 f4 g4 ~] [f3 a3 d4 f4 a4 ~] [bb3 d4 f4 a4 bb4 ~] [a3 c#4 e4 g4 a4 ~]>",
})).s("ot_rhodes").pan(.39).gain(1.02).orbit(BUS.strings).postgain(1)

riff: pair(note(part({
  Piano: "<~ ~ ~ [a1 ~ ~ ~ ~ a1 a1 ~ ~ ~ ~ ~]>",
  Strut: "<[d1 ~ d1 ~ ~ d1 d1 ~ ~ a1 ~ d1] [g1 ~ ~ g1 ~ g1 ~ ~ g1 d2 ~ ~] [d1 ~ d1 ~ ~ d1 d1 ~ ~ a1 ~ d1] [a1 ~ ~ a1 ~ a1 ~ ~ a1 e2 ~ ~]>",
  Bar: "<[~ ~ bb1 bb1 ~ bb1 ~ ~ bb1 bb1 ~ ~] [~ ~ g1 g1 ~ g1 ~ ~ g1 g1 ~ ~] [~ ~ d1 d1 ~ d1 ~ ~ d1 d1 ~ ~] [~ ~ a1 a1 ~ a1 ~ ~ a1 a1 ~ ~]>",
  Race: "<[d1 ~ d1 d1 ~ d1 d1 ~ d1 a1 ~ d1] [f1 ~ f1 f1 ~ f1 f1 ~ f1 c2 ~ f1] [g1 ~ g1 g1 ~ g1 g1 ~ g1 d2 ~ g1] [a1 ~ a1 a1 ~ a1 a1 ~ a1 e2 ~ a1]>",
  Chase: "<[~ ~ ~ ~ ~ ~ f1 ~ f1 f1 ~ f1] [~ ~ ~ ~ ~ ~ c1 ~ c1 c1 ~ c1] [~ ~ ~ ~ ~ ~ g1 ~ g1 g1 ~ g1] [~ ~ ~ ~ ~ ~ a1 ~ a1 a1 ~ a1]>",
  Rise: "<[bb1 ~ ~ bb1 ~ ~] [g1 ~ g1 g1 ~ g1] a1*6 [a1*6 ~]>",
  Last: "<[d1 ~ d1 ~ ~ d1 d1 ~ ~ a1 ~ d1] [g1 ~ ~ g1 ~ g1 ~ ~ g1 d2 ~ ~] [bb1 ~ bb1 ~ ~ bb1 bb1 ~ ~ f2 ~ bb1] [a1 ~ ~ a1 ~ a1 ~ ~ a1 e2 ~ ~]>",
})).s("ot_palm").clip(.84).velocity("[1.13 0.91 0.98 0.86]*4")).gain(1.22).orbit(BUS.guitar).postgain(1)

ring: pair(note(part({
  Piano: "~",
  Bar: "<[bb1 ~ ~ ~] [g1 ~ ~ ~] [d1 ~ ~ ~] [a1 ~ ~ ~]>",
  Race: "<[d1 ~ ~ ~] [f1 ~ ~ ~] [g1 ~ ~ ~] [a1 ~ ~ ~]>",
  Chase: "<[f1@3 ~@9] [c1@3 ~@9] [g1@3 ~@9] [a1@3 ~@9]>",
  Last: "<[d1 ~ ~ a1 ~ ~] [g1 ~ ~ d2 ~ ~] [bb1 ~ ~ f2 ~ ~] [a1 ~ ~ e2 ~ ~]>",
})).s("ot_ring")).gain(1.05).orbit(BUS.guitar).postgain(1)

bass: note(part({
  Piano: "<[bb1@3 d2@3 f2@3 f#2@3] [g2@3 f2@3 d2@3 c#2@3] [d2@3 f2@3 g2@3 ab2@3] [a2@3 e2@3 a1@3 ~@3]>",
  Lantern: "<[d1@3 a1@2 d1 d1@3 a1@3] [g1@3 d2@2 g1 g1@3 d2@3] [d1@3 a1@2 d1 d1@3 a1@3] [a1@3 e2@2 a1 a1@3 e2@3]>",
  Strut: "<[d1@2 a1 d1@2 a1 d1@2 d2 a1@2 d1] [g1@2 d2 g1@2 d2 g1@2 g2 d2@2 g1] [d1@2 a1 d1@2 a1 d1@2 d2 a1@2 d1] [a1@2 e2 a1@2 e2 a1@2 a2 e2@2 a1]>",
  Bar: "<[bb1@2 f2 bb1@2 f2 bb1@2 bb2 f2@2 bb1] [g1@2 d2 g1@2 d2 g1@2 g2 d2@2 g1] [d1@2 a1 d1@2 a1 d1@2 d2 a1@2 d1] [a1@2 e2 a1@2 e2 a1@2 a2 e2@2 a1]>",
  Race: "<[d1@2 d1 a1@3 d1@2 a1 d1@3] [f1@2 f1 c2@3 f1@2 c2 f1@3] [g1@2 g1 d2@3 g1@2 d2 g1@3] [a1@2 a1 e2@3 a1@2 e2 a1@3]>",
  Hush: "<[g1@2 d2 g1@2 d2 g1@2 g2 d2@2 g1] [d1@2 a1 d1@2 a1 d1@2 d2 a1@2 d1] [bb1@2 f2 bb1@2 f2 bb1@2 bb2 f2@2 bb1] [a1@2 e2 a1@2 e2 a1@2 a2 e2@2 a1]>",
  Chase: "<[f1@3 c2@3 f1@2 c2 f1@2 c2] [c1@3 g1@3 c1@2 g1 c1@2 g1] [g1@3 d2@3 g1@2 d2 g1@2 d2] [a1@3 e2@3 a1@2 e2 a1@2 e2]>",
  Rise: "<[bb1 f2 bb1 f2] [g1 d2 g1 d2] [a1 e2 a1 e2] [a1 e2 a1 e2]>",
  Last: "<[d1@2 a1 d1@2 a1 d1@2 d2 a1@2 d1] [g1@2 d2 g1@2 d2 g1@2 g2 d2@2 g1] [bb1@2 f2 bb1@2 f2 bb1@2 bb2 f2@2 bb1] [a1@2 e2 a1@2 e2 a1@2 a2 e2@2 a1]>",
})).s("ot_bass").clip(.95).gain(0.94).orbit(BUS.low).postgain(1)

drums: s(part({
  Piano: "<[ot_kick ~ ~ ot_rimsnare ~ ~ ~ ~ ot_kick ot_rimsnare ~ ~] [ot_kick ~ ~ ot_rimsnare ~ ot_kick ~ ~ ~ ot_rimsnare ~ ~] [ot_kick ~ ~ ot_rimsnare ~ ~ ot_kick ~ ~ ot_rimsnare ~ ot_kick] [ot_kick ~ ~ ot_snare ~ ot_kick ot_tomhi ot_tommid ot_tomlow ~ ~ ~]>",
  Lantern: "ot_kick ~ ~ ot_rimsnare ~ ~ ot_kick ~ ~ ot_rimsnare ~ ~",
  Strut: "<[ot_kick ~ ot_kick ot_snare ~ ~ ot_kick ~ ~ ot_snare ~ ot_kick] [ot_kick ~ ~ ot_snare ~ ot_kick ~ ~ ot_kick ot_snare ~ ~]>",
  Bar: "ot_kick ~ ~ ot_snare ~ ot_kick ~ ~ ot_kick ot_snare ~ ot_kick",
  Race: "ot_kick ~ ot_kick ot_snare ~ ot_kick ot_kick ~ ot_kick ot_snare ~ ot_kick",
  Hush: "~ ~ ~ ot_rimsnare ~ ot_kick",
  Chase: "<[ot_kick ~ ot_kick ot_snare ~ ~ ot_kick ~ ~ ot_snare ~ ot_kick] [ot_kick ~ ~ ot_snare ~ ot_kick ~ ~ ot_kick ot_snare ~ ~]>",
  Rise: "<[ot_kick ~ ot_snare ~] [ot_kick ot_snare ot_kick ot_snare] ot_snare*6 [ot_snare*6 ~]>",
  Last: "<[ot_kick ~ ot_kick ot_snare ~ ~ ot_kick ~ ~ ot_snare ~ ot_kick] [ot_kick ~ ~ ot_snare ~ ot_kick ~ ~ ot_kick ot_snare ~ ~]>",
})).velocity("[1 0.78 0.92 0.8]*4").gain(0.84).orbit(BUS.kit).postgain(1)

cymbals: s(part({
  Lantern: "ot_hat ~ ot_hat ot_bell ~ ot_hat ot_hat ~ ot_hat ot_bell ~ ot_hat",
  Strut: "ot_hat ~ ot_hat ot_bell ~ ot_hat ot_hat ~ ot_hat ot_bell ~ ot_hat",
  Bar: "ot_bell ~ ot_hat ot_halfhat ~ ot_hat",
  Race: "ot_crash ~ ot_hat ot_halfhat ~ ot_hat ot_bell ~ ot_hat ot_halfhat ~ ot_hat",
  Hush: "ot_hat ~ ot_hat ot_hat ~ ot_hat",
  Chase: "ot_hat ~ ot_hat ot_bell ~ ot_hat ot_hat ~ ot_hat ot_bell ~ ot_hat",
  Rise: "ot_hat*6", Last: "ot_crash ~ ot_hat ot_bell ~ ot_hat",
})).velocity("[1 0.78 0.92 0.8]*4").pan(.61).gain(0.17).orbit(BUS.highs).postgain(1)

pressure: s(part({
  Piano: "~",
  Lantern: "~ ~ ot_tomhi ~ ~ ot_tommid",
  Strut: "~ ~ ot_kick ~ ~ ot_tommid ~ ~ ot_kick ~ ~ ot_tomhi",
  Bar: "ot_tomlow ~ ~ ot_kick ~ ot_kick",
  Race: "~ ot_kick ~ ot_kick ~ ~ ~ ot_kick ~ ot_kick ~ ot_tomhi",
  Hush: "~ ~ ~ ~ ~ ot_tomlow", Chase: "ot_tomhi ot_tommid ot_tomlow ~ ~ ~",
  Rise: "ot_tomlow ~ ~ ot_tomhi ot_tommid ~",
  Last: "ot_kick ~ ~ ot_tomhi ~ ot_tommid ot_tomlow ~ ot_kick ot_snare ~ ot_kick",
})).velocity("[1 0.78 0.92 0.8]*4").gain(0.69).orbit(BUS.rush).postgain(1)

scene: s('ot_scene').n(arrange(...FORM.map((name, i) => [4, pure(i)])))

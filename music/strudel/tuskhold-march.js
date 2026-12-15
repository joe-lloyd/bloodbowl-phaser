setcpm(150 / 4)
samples('./audio/strudel.json')
const PACK = 'project://folder/overtime/'
const overtime = await fetch(PACK + 'overtime.mjs')
  .then((res) => res.text())
  .then((code) => import(URL.createObjectURL(new Blob([code], {type: 'text/javascript'}))))
  .then((pack) => pack.register(globalThis, PACK))

const FORM = ['Pipes', 'Ranks', 'Drum', 'Gate', 'Call', 'Reply', 'Siege', 'Hush', 'Roll', 'Rush', 'Breach', 'Last']
const SCENES = {menu: [1, 0, 0], drive: [0.83, 0.72, 0], final: [0.76, 0.82, 0.92]}
const dynamics = ['menu', 'drive', 'drive', 'final', 'drive', 'drive', 'drive', 'menu', 'drive', 'final', 'final', 'final']
const variation = {Call: 'Ranks', Reply: 'Drum', Breach: 'Gate'}
const part = (sections) => arrange(...FORM.map((name) => [4, sections[name] ?? sections[variation[name]] ?? silence]))
const BUS = {theme: 101, strings: 102, reply: 103, low: 104, guitar: 105, kit: 106, highs: 107, rush: 108, air: 109}
const bus = (orbit, kind, scale, weights, echo = 0) => ({orbit, kind, scale: [scale, .28], weights, echo, width: 1})
await overtime.mix({
  bpm: 150,
  buses: [
    bus(BUS.theme, 'solo', .64, [.57, .34, .18], 0.1),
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

horns: note(part({
  Call: "<[g3@3 d4@3 g4@2] ~@8 [f4@3 d4@3 bb3@2] [~@6 c4 f4]>",
  Reply: "<[eb4@3 bb3 g3@2 ~@2] [f4@3 c4 a3@2 ~@2] [g4@3 d4 bb3@2 ~@2] [g3@2 bb3 d4 g4@2 ~@2]>",
  Breach: "<[bb4@3 f4 d4@2 f4@2] [a4@3 g4 f4@4] [bb4@2 g4 eb4 g4 bb4 eb5@2] [d5@4 ~@4]>",
  Pipes: "<[g3@3 d4@3 g4@2] [~@4 d4@2 ~@2] [f4@3 d4@3 bb3@2] [c4@2 ~ c4 f4@3 ~]>",
  Ranks: "<[g3@3 d4@3 g4@2] [bb4@3 a4 g4@2 ~@2] [f4@3 d4@3 bb3@2] [a3 c4 f4@2 c4@3 ~]>",
  Drum: "<[~@4 bb3@2 g3@2] [~@4 c4@2 a3@2] [~@4 d4@2 g4@2] [~@2 bb4 a4 g4@3 ~]>",
  Gate: "<[bb4@3 f4 d4@2 f4@2] [a4@3 g4 f4@4] [g4@2 eb4 bb3 eb4@2 g4@2] [f#4@2 a4 d5@3 ~@2]>",
  Siege: "<[d4@3 bb3 g3@3 ~] [a3@2 d4 f#4 a4@2 ~@2] [bb4@3 g4 eb4@2 g4@2] [a4@4 c5@2 ~@2]>",
  Hush: "<[c4@3 ~] [~ eb4 g4 ~] [bb3@2 d4@2] [a3 ~ d4 ~]>",
  Roll: "<[eb4 ~ g4 ~] [f4 a4 c5 ~] [g4 bb4 d5 g4] [a4@2 f#4@2 d4 ~@3]>",
  Rush: "<[g4@2 bb4 eb5 bb4@2 g4@2] [a4 c5 f5@2 c5@2 a4@2] [bb4@3 d5 g5@2 d5@2] [bb4 a4 g4@2 d4@2 ~@2]>",
  Last: "<[bb4@2 f4 d4 f4@2 bb4@2] [c5@3 a4 f4@4] [g4 c5 eb5@2 c5@2 g4@2] [a4@2 f#4 d4 ~@4]>",
})).s("ot_horns").velocity("[1.09 0.88 1 0.95 1.04 0.9 1 0.94]").pan(.47).gain(0.81).orbit(BUS.theme).postgain(1)

answer: note(part({
  Call: "<~ [bb4@3 a4 g4@2 d4 ~] ~ [a4 c5 f5@2 c5 ~@3]>",
  Reply: "<[~@6 bb4 g4] [~@6 c5 a4] [~@6 d5 bb4] [~@4 d4 g4 bb4 d5]>",
  Breach: "<[d4@3 ~ f4@2 d4@2] [c4@3 ~ a4@4] [g4@2 ~ bb4 eb5@2 ~@2] [~@4 d4 f#4 a4 d5]>",
  Pipes: "<~ [g4 d5 bb4 g4] ~ [~ ~ c5 a4]>",
  Ranks: "<[~ d5 ~ bb4] [g4 ~ d4 ~] [~ f5 ~ d5] [c5@2 a4 ~]>",
  Gate: "<[d5 f5 d5 bb4] [c5 a4 c5 f5] [eb5 bb4 g4 eb4] [d4 f#4 a4 d5]>",
  Siege: "<[g4 bb4 d5@2] [f#4 a4 d5@2] [g4 bb4 eb5@2] [a4 c5 f5@2]>",
  Hush: "<[~ g4 c5 g4] [~ bb4 g4 eb4] [~ d4 g4 bb4] [a4 f#4 d4 ~]>",
  Last: "<[d5 f5 bb5 f5] [c5 a4 c5 f5] [c5 eb5 c5 g4] [d5@2 ~ ~]>",
})).s("ot_lead").n(0).pan(.58).gain(0.68).orbit(BUS.reply).postgain(1)

picking: note(part({
  Pipes: "<[g2 ~ ~ d3 ~ ~ g3 ~] [g2 ~ ~ d3 ~ ~ g3 ~] [bb2 ~ ~ f3 ~ ~ bb3 ~] [f3 ~ ~ c3 ~ ~ f3 ~]>",
  Gate: "<[bb2 f3 d4 f3] [f3 c3 a3 c3] [eb3 bb2 g3 bb2] [d3 a2 f#3 a2]>",
  Siege: "<[g2 d3 g3 d3 bb3 d3 g3 d3] [d3 a2 d3 a2 f#3 a2 d3 a2] [eb3 bb2 eb3 bb2 g3 bb2 eb3 bb2] [f3 c3 f3 c3 a3 c3 f3 c3]>",
  Hush: "<[c3 ~ g2 c3 ~ eb3 g2 eb3] [eb3 ~ bb2 eb3 ~ g2 bb2 g3] [g2 ~ d3 g3 ~ bb2 d3 bb3] [d3 ~ a2 d3 ~ f#2 a2 f#3]>",
  Roll: "<[eb3 bb2 eb3 g3] [f3 c3 f3 a3] [g2 d3 g3 bb3] [d3 a2 d3 f#3]>",
  Last: "<[bb2 f3 f4 d4] [f3 c3 c4 a3] [c3 g2 g3 eb3] [d3 a2 a3 f#3]>",
})).s("ot_clean").n(irand(3)).pan(.6).gain(0.72).orbit(BUS.strings).postgain(1)

chords: note(part({
  Pipes: "<[g3,bb2,d3] [g3,bb2,d3] [bb2,d3,f3] [f3,a2,c3]>",
  Ranks: "<[g3,bb2,d3] [g3,bb2,d3] [bb2,d3,f3] [f3,a2,c3]>",
  Drum: "<[eb3,g3,bb2] [f3,a2,c3] [g3,bb2,d3] [g3,bb2,d3]>",
  Gate: "<[bb2,d3,f3] [f3,a2,c3] [eb3,g3,bb2] [d3,f#3,a2]>",
  Siege: "<[g3,bb2,d3] [d3,f#3,a2] [eb3,g3,bb2] [f3,a2,c3]>",
  Hush: "<[c3,eb3,g3] [eb3,g3,bb2] [g3,bb2,d3] [d3,f#3,a2]>",
  Roll: "<[eb3,g3,bb2] [f3,a2,c3] [g3,bb2,d3] [d3,f#3,a2]>",
  Rush: "<[eb3,g3,bb2] [f3,a2,c3] [g3,bb2,d3] [g3,bb2,d3]>",
  Last: "<[bb2,d3,f3] [f3,a2,c3] [c3,eb3,g3] [d3,f#3,a2]>",
})).s("ot_pad").pan(.42).gain(0.18).orbit(BUS.strings).postgain(1)

air: s(part({
  Reply: "<~ ~ ~ [~ ~ ~ ~ ~ swell150 ~ ~]>",
  Gate: "<subdrop ~ ~ ~>", Rush: "<subdrop ~ ~ ~>",
  Roll: "<~ ~ ~ [~ ~ ~ ~ ~ swell150 ~ ~]>",
})).gain(1.45).orbit(BUS.air).postgain(1)

warDrums: s(part({
  Call: "<[ot_tomlow ~ ~ ot_tommid ~ ~ ot_tomhi ~] [ot_tomlow ot_tomlow ~ ot_tommid ot_tomlow ot_tommid ot_tomhi ~] [ot_tomlow ~ ~ ot_tommid ~ ~ ot_tomhi ~] [ot_tomlow ot_tomlow ot_tommid ot_tommid ot_tomhi ot_tommid ~ ~]>",
  Reply: "<[~ ~ ~ ~ ~ ~ ot_tommid ot_tomlow] [~ ~ ~ ~ ~ ~ ot_tomhi ot_tomlow] [~ ~ ~ ~ ~ ~ ot_tomhi ot_tommid] [~ ~ ~ ~ ot_tomlow ot_tommid ot_tomhi ~]>",
  Breach: "<[ot_tomlow ~ ~ ~] [ot_tomlow ~ ~ ~] [ot_tomlow ~ ot_tommid ~] [ot_tomlow ot_tommid ot_tomhi ~]>",
  Pipes: "<[ot_tomlow ~ ~ ot_tommid ~ ~ ot_tomhi ~ ot_tomlow ~ ~ ot_tommid ~ ~ ot_tomhi ~] [ot_tomlow ~ ~ ot_tommid ~ ~ ot_tomhi ~ ot_tomlow ~ ot_tommid ~ ot_tomhi ot_tommid ~ ~]>",
  Drum: "<[ot_tomlow ~ ~ ot_tommid ~ ~ ot_tomhi ~ ~@8] [ot_tomlow ~ ot_tommid ~ ot_tomlow ot_tommid ot_tomhi ~ ~@8] [ot_tomlow ot_tomlow ~ ot_tommid ot_tommid ~ ot_tomhi ~ ~@8] [ot_tomlow ot_tommid ot_tomhi ~ ~@12]>",
  Siege: "ot_tomlow ~ ot_tommid ot_tomlow ~ ot_tomhi ot_tommid ~",
  Hush: "<[ot_tomlow ~ ~ ~] [~ ~ ot_tommid ~]>",
  Roll: "<[ot_tomlow ~ ot_tommid ~] [ot_tomlow ot_tommid ot_tomlow ot_tommid] [ot_tomlow ot_tommid ot_tomhi ot_tommid ot_tomlow ot_tommid ot_tomhi ot_tommid] [ot_tomlow*4 ot_tommid*4 ot_tomhi*4 ~]>",
  Rush: "<[ot_tomlow ~ ~ ot_tommid ~ ~ ot_tomhi ~ ot_tomlow ~ ~ ot_tommid ~ ~ ot_tomhi ~] [ot_tomlow ~ ~ ot_tommid ~ ~ ot_tomhi ~ ot_tomlow ~ ot_tommid ~ ot_tomhi ot_tommid ~ ~]>",
})).pan(.37).gain(0.65).orbit(BUS.theme).postgain(1)

riff: pair(note(part({
  Call: "<[g1 ~ ~ g1 ~ ~ d2 ~] [~ ~ g1 ~ ~ ~ g1 ~] [bb1 ~ ~ bb1 ~ ~ f2 ~] [~ ~ f1 ~ ~ ~ c2 ~]>",
  Ranks: "<[g1 ~ ~ g1 ~ ~ g1 ~ g1 ~ ~ g1 ~ ~ g1 ~] [g1 ~ ~ g1 ~ ~ g1 ~ g1 ~ g1 ~ ab1 g1 ~ ~] [bb1 ~ ~ bb1 ~ ~ bb1 ~ bb1 ~ ~ bb1 ~ ~ bb1 ~] [f1 ~ ~ f1 ~ ~ f1 ~ f1 ~ f1 ~ f#1 f1 ~ ~]>",
  Drum: "<[~ ~ ~ ~ eb1 ~ eb1 ~] [~ ~ ~ ~ f1 ~ f1 ~] [~ ~ ~ ~ g1 ~ g1 ~] [~ ~ ~ ~ g1 ~ g1 ~]>",
  Gate: "<[bb1 ~ ~ bb1 bb1 ~ ~ f2 bb1 ~ ~ bb1 ~ bb1 bb1 ~] [f1 ~ ~ f1 f1 ~ ~ c2 f1 ~ ~ f1 ~ f1 f1 ~] [eb1 ~ ~ eb1 eb1 ~ ~ bb1 eb1 ~ ~ eb1 ~ eb1 eb1 ~] [d1 ~ ~ d1 d1 ~ ~ a1 d1 ~ ~ d1 ~ d1 d1 ~]>",
  Siege: "<[g1 g1 ~ ~ g1 ~ ~ g1 ~ g1 ~ ~ g1 ~ ~ g1] [d1 d1 ~ ~ d1 ~ ~ d1 ~ d1 ~ ~ d1 ~ ~ d1] [eb1 eb1 ~ ~ eb1 ~ ~ eb1 ~ eb1 ~ ~ eb1 ~ ~ eb1] [f1 f1 ~ ~ f1 ~ ~ f1 ~ f1 ~ ~ f1 ~ ~ f1]>",
  Roll: "<[eb1 ~ eb1 ~] [f1 f1 f1 ~] [g1 g1 g1 g1] [d1*4 d1*4 ~ ~]>",
  Rush: "<[eb1 eb1 ~ eb1 ~ eb1 eb1 ~ eb1 eb1 ~ eb1 ~ eb1 eb1 ~] [f1 f1 ~ f1 ~ f1 f1 ~ f1 f1 ~ f1 ~ f1 f1 ~] [g1 g1 ~ g1 ~ g1 g1 ~ g1 g1 ~ g1 ~ g1 g1 ~] [g1 g1 ~ g1 ~ g1 g1 ~ g1 g1 ~ g1 ~ g1 g1 ~]>",
  Last: "<[bb1 ~ ~ bb1 ~ ~ bb1 ~ bb1 ~ ~ bb1 ~ ~ bb1 ~] [f1 ~ ~ f1 ~ ~ f1 ~ f1 ~ f1 ~ f#1 f1 ~ ~] [c1 ~ ~ c1 ~ ~ c1 ~ c1 ~ ~ c1 ~ ~ c1 ~] [d1 ~ ~ d1 ~ ~ d1 ~ d1 ~ d1 ~ eb1 d1 ~ ~]>",
})).s("ot_palm").clip(.84).velocity("[1.13 0.91 0.98 0.86]*4")).gain(1.22).orbit(BUS.guitar).postgain(1)

ring: pair(note(part({
  Pipes: "<[g1@2 ~@6] [g1@2 ~@6] [bb1@2 ~@6] [f1@2 ~@6]>",
  Drum: "<[eb1 ~ ~ ~] [f1 ~ ~ ~] [g1 ~ ~ ~] [g1 ~ ~ ~]>",
  Gate: "<[bb1@3 ~@5] [f1@3 ~@5] [eb1@3 ~@5] [d1@3 ~@5]>",
  Siege: "<[~ ~ d2 ~] [~ ~ a1 ~] [~ ~ bb1 ~] [~ ~ c2 ~]>",
  Rush: "<[eb1 ~ ~ ~] [f1 ~ ~ ~] [g1 ~ ~ ~] [g1 ~ ~ ~]>",
  Last: "<[bb1@2 ~@6] [f1@2 ~@6] [c1@2 ~@6] [d1@2 ~@6]>",
})).s("ot_ring")).gain(1.05).orbit(BUS.guitar).postgain(1)

bass: note(part({
  Pipes: "<[g1@3 ~@3 d2@2] [g1@3 ~@3 d2@2] [bb1@3 ~@3 f2@2] [f1@3 ~@3 c2@2]>",
  Ranks: "<[g1@3 g1@3 d2@2 g1@3 g1@3 d2@2] [g1@3 g1@3 d2@2 g1@3 g1@3 d2@2] [bb1@3 bb1@3 f2@2 bb1@3 bb1@3 f2@2] [f1@3 f1@3 c2@2 f1@3 f1@3 c2@2]>",
  Drum: "<[eb1@3 ~ eb1@2 bb1@2] [f1@3 ~ f1@2 c2@2] [g1@3 ~ g1@2 d2@2] [g1@3 ~ g1@2 d2@2]>",
  Gate: "<[bb1@3 bb1 f2@2 bb1@2] [f1@3 f1 c2@2 f1@2] [eb1@3 eb1 bb1@2 eb1@2] [d1@3 d1 a1@2 d1@2]>",
  Siege: "<[g1 g1@2 g1 g1@3 d2] [d1 d1@2 d1 d1@3 a1] [eb1 eb1@2 eb1 eb1@3 bb1] [f1 f1@2 f1 f1@3 c2]>",
  Hush: "<[c1@2 ~ ~] [eb1@2 ~ ~] [g1@2 ~ ~] [d1@2 ~ ~]>",
  Roll: "<[eb1 eb1 eb1 ~] [f1 f1 f1 ~] [g1 g1 g1 ~] [d1 d1 d1 ~]>",
  Rush: "<[eb1@3 eb1 bb1@2 eb1@2] [f1@3 f1 c2@2 f1@2] [g1@3 g1 d2@2 g1@2] [g1@3 g1 d2@2 g1@2]>",
  Last: "<[bb1@3 bb1@3 f2@2] [f1@3 f1@3 c2@2] [c1@3 c1@3 g1@2] [d1@3 d1@3 a1@2]>",
})).s("ot_bass").clip(.95).gain(0.94).orbit(BUS.low).postgain(1)

drums: s(part({
  Reply: "<[ot_kick ~ ~ ~ ot_snare ~ ~ ~] [ot_kick ~ ~ ~ ot_snare ~ ~ ~] [ot_kick ~ ot_kick ~ ot_snare ~ ~ ~] [ot_kick ot_kick ~ ot_kick ot_snare ~ ot_tommid ot_tomlow]>",
  Pipes: "ot_kick ~ ~ ~ ot_snare ~ ~ ~",
  Ranks: "<[ot_kick ~ ~ ot_tomlow ~ ~ ot_kick ~ ot_snare ~ ~ ot_kick ~ ~ ot_tommid ~] [ot_kick ~ ~ ot_kick ~ ~ ot_tommid ~ ot_snare ~ ot_kick ~ ot_tomlow ot_tomlow ~ ~]>",
  Drum: "ot_kick ~ ~ ~ ot_snare ~ ot_kick ~",
  Gate: "<[ot_kick ~ ~ ot_kick ot_snare ~ ot_kick ~ ot_kick ~ ~ ot_kick ot_snare ~ ot_kick ~] [ot_kick ~ ot_kick ~ ot_snare ~ ot_kick ot_kick ot_kick ~ ~ ot_kick ot_snare ot_tomhi ot_tommid ot_tomlow]>",
  Siege: "ot_kick ot_kick ~ ~ ot_snare ~ ~ ot_kick ~ ot_kick ~ ~ ot_snare ~ ~ ot_kick",
  Hush: "~ ot_rimsnare ~ ot_rimsnare",
  Roll: "<[ot_kick ~ ~ ot_snare ~ ~ ot_kick ~] [ot_kick ~ ot_snare ~ ot_kick ~ ot_snare ~] [ot_kick ot_snare ot_kick ot_snare ot_kick ot_snare ot_kick ot_snare] [ot_snare*4 ot_tommid*4 ot_tomlow*2 ~]>",
  Rush: "<[ot_kick ~ ~ ot_kick ot_snare ~ ot_kick ~ ot_kick ~ ~ ot_kick ot_snare ~ ot_kick ~] [ot_kick ~ ot_kick ~ ot_snare ~ ot_kick ot_kick ot_kick ~ ~ ot_kick ot_snare ot_tomhi ot_tommid ot_tomlow]>",
  Last: "<[ot_kick ~ ~ ot_tomlow ~ ~ ot_kick ~ ot_snare ~ ~ ot_kick ~ ~ ot_tommid ~] [ot_kick ~ ~ ot_kick ~ ~ ot_tommid ~ ot_snare ~ ot_kick ~ ot_tomlow ot_tomlow ~ ~]>",
})).velocity("[1 0.78 0.92 0.8]*4").gain(0.84).orbit(BUS.kit).postgain(1)

cymbals: s(part({
  Pipes: "~ ~ ot_hat ~",
  Ranks: "ot_bell ~ ot_hat ot_bell ~ ot_hat ot_bell ~",
  Drum: "ot_halfhat ~ ~ ot_hat",
  Gate: "ot_crash ot_hat ot_halfhat ot_hat ot_bell ot_hat ot_halfhat ot_hat",
  Siege: "ot_halfhat ot_hat ot_halfhat ot_hat", Hush: "~ ot_hat ~ ot_hat",
  Roll: "ot_hat*8", Rush: "ot_china ot_halfhat ot_bell ot_halfhat",
  Last: "ot_crash ot_hat ot_bell ot_hat",
})).velocity("[1 0.78 0.92 0.8]*4").pan(.61).gain(0.17).orbit(BUS.highs).postgain(1)

pressure: s(part({
  Call: "~",
  Reply: "<~ ~ [~ ot_kick ~ ot_kick] [~ ot_tommid ot_tomlow ~]>",
  Pipes: "~ ~ ot_tommid ot_tomlow",
  Ranks: "~ ~ ot_kick ~ ot_kick ~ ot_tomhi ot_tommid",
  Drum: "~ ot_tommid ~ ot_tomhi ~ ot_kick ~ ot_kick",
  Gate: "~ ot_kick ot_kick ~ ot_kick ~ ot_kick ~",
  Siege: "ot_tomlow ~ ot_tomhi ~ ot_tommid ~ ot_tomhi ~",
  Hush: "~ ~ ~ ot_tomlow",
  Roll: "<~ [~ ot_kick ~ ot_kick] [ot_kick ot_kick ot_kick ot_kick] [ot_kick*4 ot_kick*4 ~ ~]>",
  Rush: "ot_kick ot_kick ot_snare ot_kick ot_kick ot_kick ot_snare ot_kick",
  Last: "ot_tomlow ~ ot_kick ~ ot_tomhi ot_tommid ot_tomlow ~",
})).velocity("[1 0.78 0.92 0.8]*4").gain(0.69).orbit(BUS.rush).postgain(1)

scene: s('ot_scene').n(arrange(...FORM.map((name, i) => [4, pure(i)])))

setcpm(156 / 4)
samples('./audio/strudel.json')
const PACK = 'project://folder/overtime/'
const overtime = await fetch(PACK + 'overtime.mjs')
  .then((res) => res.text())
  .then((code) => import(URL.createObjectURL(new Blob([code], {type: 'text/javascript'}))))
  .then((pack) => pack.register(globalThis, PACK))

const FORM = ['Dawn', 'Run', 'Turn', 'Flight', 'Run', 'Mist', 'Lift', 'Fall', 'Turn', 'Flight', 'Crown', 'Mist']
const SCENES = {menu: [1, 0, 0], drive: [0.83, 0.72, 0], final: [0.76, 0.82, 0.92]}
const dynamics = ['menu', 'drive', 'drive', 'final', 'drive', 'menu', 'drive', 'final', 'drive', 'final', 'final', 'menu']
const part = (sections) => arrange(...FORM.map((name) => [4, sections[name] ?? silence]))
const BUS = {theme: 101, strings: 102, reply: 103, low: 104, guitar: 105, kit: 106, highs: 107, rush: 108, air: 109}
const bus = (orbit, kind, scale, weights, echo = 0) => ({orbit, kind, scale: [scale, .28], weights, echo, width: 1})
await overtime.mix({
  bpm: 156,
  buses: [
    bus(BUS.theme, 'solo', .64, [.57, .22, .11], 0.24),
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

flute: note(part({
  Dawn: "<[~ c#5 f#5@2 g#5 a5@2 c#6] [b5@3 g#5 e5@2 ~@2] [d#5 f#5 b5@3 a5 g#5 f#5] [[e5 f#5] c#5@3 ~@4]>",
  Run: "<[c#5 f#5 a5@2 ~ g#5 f#5 e5] [b4 e5 g#5@2 b5@2 ~@2] [f#5@3 d#5 b4@2 c#5 d#5] [[e5 f#5] a5@2 g#5 f#5@3 ~]>",
  Turn: "<[a5@3 f#5 e5 d5@2 ~] [c#5@2 e5 f#5 a5@2 c#6@2] [b5 a5 g#5 e5 b4@2 e5@2] [g#5@2 f5@2 c#5@2 ~@2]>",
  Flight: "<[e5 a5@3 b5 c#6@2 a5] [g#5 e5@2 b4 e5 g#5 b5@2] [d#6@2 c#6 b5 f#5@2 [g#5 a5] b5] [a5@3 g#5 f#5@3 ~]>",
  Mist: "<[~@2 b4 d#5 f#5@3 ~] [~@4 a5 g#5 f#5@2] [e5@3 b4 ~@4] [~@6 c#5 e5]>",
  Lift: "<[d5 f#5 a5 d6] [e5 g#5 b5 e6] [a5 f#5 c#6 a5 b5 a5 g#5 f#5] [g#5@3 f5 c#5 ~@3]>",
  Fall: "<[~@2 f#5 c#5 ~@4] [~@2 a5 g#5 ~@4] [b4@3 ~ f#5@2 d#5@2] [e5@3 ~ b5 g#5 f#5 e5]>",
  Crown: "<[e5 a5 b5 c#6@3 b5 a5] [d#6@2 c#6 b5 f#5@2 a5 b5] [c#6@3 a5 f#5@2 [g#5 a5] c#6] [b5@2 g#5 e5@3 ~@2]>",
})).s("ot_flute").velocity("[1.09 0.88 1 0.95 1.04 0.9 1 0.94]").pan(.47).gain(0.96).orbit(BUS.theme).postgain(1)

answer: note(part({
  Dawn: "<~ [~ ~ b4 g#4] ~ [~ ~ c#5 e5]>",
  Run: "<[~ f#4 ~ c#5 ~ a4 ~ c#5] [~ e4 ~ b4 ~ g#4 b4 ~] [~ b4 ~ d#5 ~ f#5 ~ d#5] [~ c#5 ~ a4 ~ g#4 f#4 ~]>",
  Flight: "<[a4 ~ e5 c#5 ~ e5 ~ c#5] [b4 ~ e5 b4 ~ g#4 ~ b4] [b4 ~ d#5 ~ f#5 d#5 b4 ~] [c#5 a4 ~ e5 f#5@2 ~@2]>",
  Fall: "<[f#4 ~ f#4 ~ ~ c#5 ~ ~] [f#4 ~ a4 ~ ~ e5 ~ ~] [b4 f#5 ~ d#5] [g#4 b4 e5 b4]>",
  Crown: "<[a4 c#5 e5 a5] [b4 d#5 f#5 b5] [c#5 a4 f#4 c#5] [e5 b4 g#4 e4]>",
})).s("ot_chip").n(3).pan(.58).gain(0.58).orbit(BUS.reply).postgain(1)

picking: note(part({
  Dawn: "<[f#2 c#3 a3 c#3 f#3 c#3 a3 c#4] [e3 b2 e3 ab3 b3 ab3 e3 b2] [b2 f#3 eb4 f#3 b3 f#3 eb4 f#4] [f#2 c#3 f#3 a3 c#4 a3 f#3 c#3]>",
  Run: "<[f#2 ~ c#3 ~ a3 c#3 ~ f#3] [e3 ~ b2 ~ ab3 b2 ~ e3] [b2 ~ f#3 ~ eb4 f#3 ~ b3] [f#2 ~ c#3 ~ a3 c#3 ~ f#3]>",
  Turn: "<[d3 a2 f#3 a2 d3 a2 f#3 a3] [a2 e3 a3 c#4 e4 c#4 a3 e3] [e3 b2 ab3 b2 e3 b2 ab3 b3] [c#3 ab2 c#3 f3 ab3 f3 c#3 ab2]>",
  Flight: "<[a2 e3 c#4 e4] [e3 b2 ab3 b3] [b2 f#3 eb4 f#4] [f#2 c#3 a3 c#4]>",
  Mist: "<[b2 ~ f#3 b3 ~ f#4 eb4 f#3] [f#2 ~ c#3 f#3 ~ c#4 a3 c#3] [e3 ~ b2 e3 ~ b3 ab3 b2] [f#2 ~ c#3 f#3 ~ c#4 a3 c#3]>",
  Lift: "<[d3 f#2 a2 d3 f#3 d3 a2 f#2] [e3 ab2 b2 e3 ab3 e3 b2 ab2] [f#2 a2 c#3 f#3 a3 f#3 c#3 a2] [c#3 f3 ab2 c#3 f3 c#3 ab2 f3]>",
  Crown: "<[a2 e3 c#4 e3 a3 e3 c#4 e4] [b2 f#3 b3 eb4 f#4 eb4 b3 f#3] [f#2 c#3 a3 c#3 f#3 c#3 a3 c#4] [e3 b2 e3 ab3 b3 ab3 e3 b2]>",
})).s("ot_clean").n(irand(3)).pan(.6).gain(0.72).orbit(BUS.strings).postgain(1)

chords: note(part({
  Dawn: "<[f#3,a2,c#3] [e3,ab3,b2] [b2,eb3,f#3] [f#3,a2,c#3]>",
  Run: "<[f#3,a2,c#3] [e3,ab3,b2] [b2,eb3,f#3] [f#3,a2,c#3]>",
  Turn: "<[d3,f#3,a2] [a2,c#3,e3] [e3,ab3,b2] [c#3,f3,ab3]>",
  Flight: "<[a2,c#3,e3] [e3,ab3,b2] [b2,eb3,f#3] [f#3,a2,c#3]>",
  Mist: "<[b2,eb3,f#3] [f#3,a2,c#3] [e3,ab3,b2] [f#3,a2,c#3]>",
  Lift: "<[d3,f#3,a2] [e3,ab3,b2] [f#3,a2,c#3] [c#3,f3,ab3]>",
  Fall: "<[f#3,a2,c#3] [f#3,a2,c#3] [b2,eb3,f#3] [e3,ab3,b2]>",
  Crown: "<[a2,c#3,e3] [b2,eb3,f#3] [f#3,a2,c#3] [e3,ab3,b2]>",
})).s("ot_pad").pan(.42).gain(0.18).orbit(BUS.strings).postgain(1)

air: s(part({
  Flight: "<subdrop ~ ~ ~>", Fall: "<subdrop ~ ~ ~>",
  Turn: "<~ ~ ~ [~ ~ ~ ~ ~ swell156 ~ ~]>", Lift: "<~ ~ ~ [~ ~ ~ ~ ~ swell156 ~ ~]>",
})).gain(1.45).orbit(BUS.air).postgain(1)

sparrows: note(part({
  Dawn: "<[~ ~ f#4 ~ ~ a4 ~ c#5] [~ b4 ~ e4 ~ b4 ~ ~] [~ ~ b4 ~ ~ f#4 ~ d#4] [~ ~ c#5 a4 ~ f#4 ~ ~]>",
  Mist: "<[b4 ~ d#5 ~ ~ b4 ~ f#4] [a4 ~ c#5 ~ ~ a4 ~ f#4] [g#4 ~ b4 ~ ~ e5 ~ b4] [a4 ~ c#5 ~ ~ f#5 ~ ~]>",
})).s("ot_pizzicato").pan(.39).gain(0.49).orbit(BUS.reply).postgain(1)

riff: pair(note(part({
  Run: "<[f#1 ~ ~ f#1 ~ ~ c#2 ~ f#1 ~ f#1 ~ ~ f#1 ~ ~] [e1 ~ ~ e1 ~ ~ e1 ~ ~ ~ e1 ~ b1 ~ e1 ~] [b1 ~ ~ b1 ~ ~ f#2 ~ b1 ~ b1 ~ ~ b1 ~ ~] [f#1 ~ ~ f#1 ~ ~ f#1 ~ ~ ~ f#1 ~ c#2 ~ f#1 ~]>",
  Turn: "<[d1 ~ ~ d1 ~ d1 ~ ~] [a1 ~ ~ a1 ~ a1 ~ ~] [e1 ~ ~ e1 ~ e1 ~ ~] [c#1 ~ ~ c#1 ~ c#1 ~ ~]>",
  Flight: "<[a1 ~ a1 a1 ~ ~ a1 ~ e2 ~ a1 ~ ~ a1 a1 ~] [e1 ~ ~ e1 ~ e1 ~ e1 ~ ~ e1 e1 ~ b1 ~ ~] [b1 ~ b1 b1 ~ ~ b1 ~ f#2 ~ b1 ~ ~ b1 b1 ~] [f#1 ~ ~ f#1 ~ f#1 ~ f#1 ~ ~ f#1 f#1 ~ c#2 ~ ~]>",
  Lift: "<[d1 d1 ~ d1 d1 ~ d1 ~] [e1 e1 ~ e1 e1 ~ e1 e1] [f#1 f#1 ~ f#1 f#1 ~ f#1 ~] [c#1 c#1 ~ c#1 c#1 ~ c#1 c#1]>",
  Fall: "<[f#1 ~ f#1 ~ ~ c#2 ~ ~ f#1 ~ ~ f#1 ~ ~ ~ ~] [f#1 ~ f#1 ~ ~ c#2 ~ ~ f#1 ~ ~ f#1 ~ ~ ~ ~] [b1 ~ b1 ~ ~ f#2 ~ ~ b1 ~ ~ b1 ~ ~ ~ ~] [e1 ~ e1 ~ ~ b1 ~ ~ e1 ~ ~ e1 ~ ~ ~ ~]>",
  Crown: "<[a1 ~ a1 a1 ~ ~ a1 ~ e2 ~ a1 ~ ~ a1 a1 ~] [b1 ~ ~ b1 ~ b1 ~ b1 ~ ~ b1 b1 ~ f#2 ~ ~] [f#1 ~ f#1 f#1 ~ ~ f#1 ~ c#2 ~ f#1 ~ ~ f#1 f#1 ~] [e1 ~ ~ e1 ~ e1 ~ e1 ~ ~ e1 e1 ~ b1 ~ ~]>",
})).s("ot_palm").clip(.84).velocity("[1.13 0.91 0.98 0.86]*4")).gain(1.22).orbit(BUS.guitar).postgain(1)

ring: pair(note(part({
  Dawn: "<[f#1@2 ~@6] [e1@2 ~@6] [b1@2 ~@6] [f#1@2 ~@6]>",
  Turn: "<[d1@2 ~@6] [a1@2 ~@6] [e1@2 ~@6] [c#1@2 ~@6]>",
  Flight: "<[a1@2 ~@6] [e1@2 ~@6] [b1@2 ~@6] [f#1@2 ~@6]>",
  Fall: "<[~ ~ ~ f#1 ~ ~ ~ ~] [~ ~ ~ f#1 ~ ~ ~ ~] [~ ~ ~ b1 ~ ~ ~ ~] [~ ~ ~ e1 ~ ~ ~ ~]>",
  Crown: "<[a1 ~ e2 ~] [b1 ~ f#2 ~] [f#1 ~ c#2 ~] [e1 ~ b1 ~]>",
})).s("ot_ring")).gain(1.05).orbit(BUS.guitar).postgain(1)

bass: note(part({
  Dawn: "<[f#1@3 ~ c#2@2 ~@2] [e1@3 ~ b1@2 ~@2] [b1@3 ~ f#2@2 ~@2] [f#1@3 ~ c#2@2 ~@2]>",
  Run: "<[f#1@3 f#1@3 c#2@2 f#1@2 f#1@3 f#1@3] [e1@3 e1@3 b1@2 e1@2 e1@3 e1@3] [b1@3 b1@3 f#2@2 b1@2 b1@3 b1@3] [f#1@3 f#1@3 c#2@2 f#1@2 f#1@3 f#1@3]>",
  Turn: "<[d1@3 d1@2 a1@3] [a1@3 a1@2 e2@3] [e1@3 e1@2 b1@3] [c#1@3 c#1@2 ab1@3]>",
  Flight: "<[a1@2 e2 a1 a1@2 e2@2 a1@2 a1@3 e2@3] [e1@2 b1 e1 e1@2 b1@2 e1@2 e1@3 b1@3] [b1@2 f#2 b1 b1@2 f#2@2 b1@2 b1@3 f#2@3] [f#1@2 c#2 f#1 f#1@2 c#2@2 f#1@2 f#1@3 c#2@3]>",
  Mist: "<[b1@4 ~@4] [f#1@4 ~@4] [e1@4 ~@4] [f#1@4 ~@4]>",
  Lift: "<[d1 d1 d1 a1] [e1 e1 e1 b1] [f#1 f#1 f#1 c#2] [c#1 c#1 c#1 ab1]>",
  Fall: "<[f#1 f#1 ~ c#2 f#1@2 f#1 ~] [f#1 f#1 ~ c#2 f#1@2 f#1 ~] [b1 b1 ~ f#2 b1@2 b1 ~] [e1 e1 ~ b1 e1@2 e1 ~]>",
  Crown: "<[a1@3 e2 a1@2 e2@2] [b1@3 f#2 b1@2 f#2@2] [f#1@3 c#2 f#1@2 c#2@2] [e1@3 b1 e1@2 b1@2]>",
})).s("ot_bass").clip(.95).gain(0.94).orbit(BUS.low).postgain(1)

drums: s(part({
  Dawn: "ot_kick ~ ~ ~ ot_rimsnare ~ ~ ~",
  Run: "<[ot_kick ~ ~ ot_kick ot_snare ~ ot_kick ~ ot_kick ~ ot_kick ~ ot_snare ot_kick ~ ~] [ot_kick ~ ~ ot_kick ot_snare ~ ot_kick ~ ~ ~ ot_kick ~ ot_snare ~ ot_kick ~]>",
  Turn: "ot_kick ~ ~ ot_kick ot_snare ~ ot_kick ~ ot_kick ~ ~ ot_kick ot_snare ot_kick ~ ot_kick",
  Flight: "<[ot_kick ~ ot_kick ot_kick ot_snare ~ ot_kick ~ ot_kick ~ ot_kick ~ ot_snare ot_kick ot_kick ~] [ot_kick ~ ~ ot_kick ot_snare ot_kick ~ ot_kick ~ ~ ot_kick ot_kick ot_snare ot_kick ~ ~]>",
  Mist: "~ ~ ot_rimsnare ~",
  Lift: "<[ot_kick ~ ot_snare ~] [ot_kick ot_snare ot_kick ot_snare] [ot_kick ot_snare ot_kick ot_snare ot_kick ot_snare ot_kick ot_snare] [ot_snare*4 ot_snare*4 ot_tomhi ot_tommid ot_tomlow ~ ~ ~]>",
  Fall: "ot_kick ~ ot_kick ~ ~ ot_kick ~ ~ ot_snare ~ ~ ot_kick ~ ~ ~ ~",
  Crown: "<[ot_kick ~ ot_kick ot_kick ot_snare ~ ot_kick ~ ot_kick ~ ot_kick ~ ot_snare ot_kick ot_kick ~] [ot_kick ~ ~ ot_kick ot_snare ot_kick ~ ot_kick ~ ~ ot_kick ot_kick ot_snare ot_kick ~ ~]>",
})).velocity("[1 0.78 0.92 0.8]*4").gain(0.84).orbit(BUS.kit).postgain(1)

cymbals: s(part({
  Dawn: "~ ot_hat ~ ot_hat",
  Run: "ot_hat ot_hat ot_halfhat ot_hat ot_hat ot_hat ot_halfhat ot_hat",
  Turn: "ot_halfhat ot_hat ot_hat ot_hat",
  Flight: "ot_crash ot_hat ot_halfhat ot_hat ot_bell ot_hat ot_halfhat ot_hat",
  Mist: "ot_hat ~ ~ ot_hat ~ ~ ot_hat ~", Lift: "ot_hat*8",
  Fall: "ot_china ~ ot_hat ~", Crown: "ot_crash ot_halfhat ot_bell ot_halfhat",
})).velocity("[1 0.78 0.92 0.8]*4").pan(.61).gain(0.17).orbit(BUS.highs).postgain(1)

pressure: s(part({
  Dawn: "~ ~ ot_tomhi ~",
  Run: "~ ot_kick ~ ot_kick ~ ot_tomhi ~ ot_tommid",
  Turn: "ot_kick ~ ~ ot_kick ~ ot_kick ot_tomhi ot_tommid",
  Flight: "~ ot_kick ~ ~ ot_kick ~ ~ ot_kick ~ ot_kick ~ ot_kick ~ ~ ot_tomhi ot_tommid",
  Mist: "~ ~ ~ ot_tomlow",
  Lift: "<~ [~ ot_tomhi ~ ot_tommid] [ot_tomlow ot_tomhi ot_tommid ot_tomhi] [ot_tomlow*4 ot_tommid*4 ot_tomhi*4 ~]>",
  Fall: "ot_kick ~ ot_tomlow ~ ~ ot_kick ~ ot_tomhi",
  Crown: "ot_kick ~ ~ ot_kick ~ ot_kick ~ ot_kick ot_kick ~ ot_kick ~ ot_snare ~ ot_tomhi ot_tommid",
})).velocity("[1 0.78 0.92 0.8]*4").gain(0.69).orbit(BUS.rush).postgain(1)

scene: s('ot_scene').n(arrange(...FORM.map((name, i) => [4, pure(i)])))

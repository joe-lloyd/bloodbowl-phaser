setcpm(150 / 4)
samples('./audio/strudel.json')
const PACK = 'project://folder/overtime/'
const overtime = await fetch(PACK + 'overtime.mjs')
  .then((res) => res.text())
  .then((code) => import(URL.createObjectURL(new Blob([code], {type: 'text/javascript'}))))
  .then((pack) => pack.register(globalThis, PACK))

const FORM = ['Glass', 'Orbit', 'Wake', 'Storm', 'Hush', 'Drift', 'Eclipse', 'Fall', 'Return', 'Toll', 'Crown', 'Coda']
const SCENES = {menu: [1, 0, 0], drive: [0.83, 0.72, 0], final: [0.76, 0.82, 0.92]}
const dynamics = ['menu', 'drive', 'drive', 'final', 'menu', 'drive', 'drive', 'final', 'drive', 'final', 'final', 'menu']
const variation = {Coda: 'Glass', Eclipse: 'Wake', Return: 'Orbit', Toll: 'Storm'}
const part = (sections) => arrange(...FORM.map((name) => [4, sections[name] ?? sections[variation[name]] ?? silence]))
const BUS = {theme: 101, strings: 102, reply: 103, low: 104, guitar: 105, kit: 106, highs: 107, rush: 108, air: 109}
const bus = (orbit, kind, scale, weights, echo = 0) => ({orbit, kind, scale: [scale, .28], weights, echo, width: 1})
await overtime.mix({
  bpm: 150,
  buses: [
    bus(BUS.theme, 'solo', .64, [.57, .29, .15], 0.28),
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

crystal: note(part({
  Eclipse: "<[a5@2 ~@4] [g5@2 ~@4] [e5 ~ ~ b5 ~ ~] [f#5@2 ~ d#5 ~@2]>",
  Return: "<[e5@3 ~ b4 ~] [c5@3 ~ g4 ~] [a4 ~ e5 ~ c5 ~] [b4 ~ d#5 f#5 ~ ~]>",
  Toll: "<[b5@3 ~@3] [a5@3 ~@3] [g5@3 ~ b5 a5] [f#5@2 d#5 b4@2 ~]>",
  Coda: "<[b5@3 g5@2 e5 ~@3 b4@3] [g5@2 e5 c5@3 ~@3 g4@3] [a4@2 c5 e5@3 a5@3 ~@3] [b5@3 f#5@2 d#5 ~@6]>",
  Glass: "<[e5 ~ b5 g5 ~ ~ f#5 ~ e5 ~ ~ b4] [c5 ~ e5 g5 ~ ~ b5 ~ ~ g5 ~ ~] [a4 ~ e5 c5 ~ ~ a5 ~ e5 c5 ~ ~] [b4 ~ f#5 d#5 ~ ~ b5 ~ ~ ~@3]>",
  Orbit: "<[e5@2 b5 g5@3 ~@2 f#5 e5@2 b4] [c5@2 e5 g5@3 c6@2 b5 g5@3] [a5@3 e5@2 c5 b4@2 c5 e5@3] [f#5@2 d#5 b4@3 b5@3 ~@3]>",
  Wake: "<[a5 e5 c5 a4 ~ ~] [g5 e5 c5 g4 b4 c5] [b4 e5 g5 b5 e6 b5] [d#6 b5 f#5 d#5 ~ ~]>",
  Storm: "<[b5@3 a5@2 g5 d5@2 g5 b5@3] [a5@3 f#5@2 d5 a4@2 d5 f#5@3] [g5@2 f#5 e5@3 b5@2 a5 g5@2 e5] [d#5@2 f#5 b5@3 ~@3 b4 d#5 f#5]>",
  Hush: "<[c6@3 ~ g5@2] [~ b5 ~ d5 ~ ~] [a5@3 ~ e5@2] [~ f#5 ~ b4 ~ ~]>",
  Drift: "<[b4 e5 g5 f#5 e5 b4] [a4 d5 f#5 e5 d5 a4] [g4 c5 e5 d5 c5 g4] [f#4 b4 d#5 f#5 b5 ~]>",
  Fall: "<[~ ~ e5 ~ ~ b4] [~ ~ g5 ~ ~ f#5] [~ ~ e5 ~ ~ c5] [~ ~ b4 ~ d#5 f#5]>",
  Crown: "<[g5 b5 d6 b5 a5 g5] [f#5 a5 d6 a5 f#5 d5] [e5 g5 c6 b5 g5 e5] [d#5 f#5 b5 f#5 d#5 b4]>",
})).s("crystal").velocity("[1.09 0.88 1 0.95 1.04 0.9 1 0.94]").pan(.47).gain(2.25).release(.18).orbit(BUS.theme).postgain(1)

answer: note(part({
  Eclipse: "<[~ a3 c4 e4@3] [~ c4 e4 g4@3] [~ b3 e4 g4@2 b4] [b4@3 a4 f#4 d#4]>",
  Return: "<[~@2 b3 e4 g4 b4] [~@2 g3 c4 e4 g4] [~@2 a3 c4 e4 a4] [f#4@2 b4 d#5@2 ~]>",
  Toll: "<[b4@3 a4@2 g4 d4@2 g4 b4@3] [a4@3 f#4@2 d4 a3@2 d4 f#4@3] [g4@2 f#4 e4@3 b4@2 a4 g4@2 e4] [d#4@2 f#4 b4@3 ~@3 b3 d#4 f#4]>",
  Orbit: "<[~ ~ ~ b4 g4 e4] [~ ~ ~ g4 e4 c4] [~ ~ ~ e4 c4 a3] [~ ~ ~ b3 d#4 f#4]>",
  Wake: "<[a4@3 e4@3] [g4@3 c5@3] [b4@3 g4@3] [f#4@2 d#4 b3@3]>",
  Storm: "<[g4@3 d5@2 b4] [f#4@3 a4@2 f#4] [e4@3 g4@2 b4] [b4@2 a4 f#4@3]>",
  Hush: "<[~ e4 g4 b4@3] [~ d4 g4 b4@3] [~ c4 e4 a4@3] [f#4 d#4 b3 ~@3]>",
  Fall: "<[e4@3 ~@3] [b4@3 ~@3] [c5@2 b4 g4@3] [f#4@2 d#4 b3@3]>",
  Crown: "<[g4 b4 d5@4] [a4 d5 f#5@4] [g5@3 e5@3] [f#5@3 b4@3]>",
})).s("ot_violin").n(0).pan(.58).gain(0.85).orbit(BUS.reply).postgain(1)

picking: note(part({
  Glass: "<[e3 ~ b2 g3 ~ e3] [c3 ~ g3 e4 ~ c4] [a2 ~ e3 c4 ~ a3] [b2 ~ f#3 eb4 ~ b3]>",
  Orbit: "<[e3 b2 g3 b3 g3 b2 e3 b2 g3 b3 g3 b2] [c3 g3 e4 g4 e4 g3 c3 g3 e4 g4 e4 g3] [a2 e3 c4 e4 c4 e3 a2 e3 c4 e4 c4 e3] [b2 f#3 eb4 f#4 eb4 f#3 b2 f#3 eb4 f#4 eb4 f#3]>",
  Hush: "<[c3 ~ g3 e4 ~ ~] [g2 ~ d3 b3 ~ ~] [a2 ~ e3 c4 ~ ~] [b2 ~ f#3 eb4 ~ ~]>",
  Drift: "<[e3 b2 g3 b3 g3 b2 e3 b2 g3 b3 g3 b2] [d3 a2 f#3 a3 f#3 a2 d3 a2 f#3 a3 f#3 a2] [c3 g3 e4 g4 e4 g3 c3 g3 e4 g4 e4 g3] [b2 f#3 eb4 f#4 eb4 f#3 b2 f#3 eb4 f#4 eb4 f#3]>",
  Crown: "<[g2 d3 g3 b3 d4 b3] [d3 a2 d3 f#3 a3 f#3] [c3 g3 c4 e4 g4 e4] [b2 f#3 b3 eb4 f#4 eb4]>",
})).s("ot_clean").n(irand(3)).pan(.6).gain(0.72).orbit(BUS.strings).postgain(1)

chords: note(part({
  Glass: "<[e3,g3,b2] [c3,e3,g3] [a2,c3,e3] [b2,eb3,f#3]>",
  Orbit: "<[e3,g3,b2] [c3,e3,g3] [a2,c3,e3] [b2,eb3,f#3]>",
  Wake: "<[a2,c3,e3] [c3,e3,g3] [e3,g3,b2] [b2,eb3,f#3]>",
  Storm: "<[g3,b2,d3] [d3,f#3,a2] [e3,g3,b2] [b2,eb3,f#3]>",
  Hush: "<[c3,e3,g3] [g3,b2,d3] [a2,c3,e3] [b2,eb3,f#3]>",
  Drift: "<[e3,g3,b2] [d3,f#3,a2] [c3,e3,g3] [b2,eb3,f#3]>",
  Fall: "<[e3,g3,b2] [e3,g3,b2] [c3,e3,g3] [b2,eb3,f#3]>",
  Crown: "<[g3,b2,d3] [d3,f#3,a2] [c3,e3,g3] [b2,eb3,f#3]>",
})).s("ot_pad").pan(.42).gain(0.18).orbit(BUS.strings).postgain(1)

air: s(part({
  Return: "<~ ~ ~ [~ ~ ~ ~ ~ swell150 ~ ~]>",
  Storm: "<subdrop ~ ~ ~>", Fall: "<subdrop ~ ~ ~>",
  Wake: "<~ ~ ~ [~ ~ ~ ~ ~ swell150 ~ ~]>", Drift: "<~ ~ ~ [~ ~ ~ ~ ~ swell150 ~ ~]>",
})).gain(1.45).orbit(BUS.air).postgain(1)

veil: note(part({
  Eclipse: "<[[a3,e4]@2 ~] [[c4,g4]@2 ~] [[b3,e4]@2 ~] [[f#3,b3] ~ ~]>",
  Return: "<~ ~ [[a3,c4]@2 ~] [[b3,f#4]@2 ~]>",
  Glass: "<[e4,g4] [c4,e4] [a3,c4] [b3,d#4]>", Drift: "<[e4,b4] [d4,a4] [c4,g4] [b3,f#4]>",
  Storm: "<[g3,b3] [d4,f#4] [e4,g4] [b3,d#4]>",
})).s("ot_organ").pan(.39).gain(0.31).orbit(BUS.strings).postgain(1)

riff: pair(note(part({
  Eclipse: "<~ ~ [e1 ~ e1 e1 ~ e1] [b1*3 b1*3 ~ ~]>",
  Return: "<~ ~ [a1 ~ e2 a1 ~ e2] [b1 b1 b1 b1 ~ ~]>",
  Orbit: "<[e1 ~ e1 ~ ~ e1 e1 ~ e1 ~ ~ b1] [c2 ~ ~ c2 ~ c2 c2 ~ ~ g2 c2 ~] [a1 ~ a1 ~ ~ a1 a1 ~ a1 ~ ~ e2] [b1 ~ ~ b1 ~ b1 b1 ~ ~ f#2 b1 ~]>",
  Wake: "<[a1 ~ a1 a1 ~ a1 a1 ~ a1 a1 ~ ~] [c2 ~ c2 c2 ~ c2 c2 ~ c2 c2 ~ ~] [e1 ~ e1 e1 ~ e1 e1 ~ e1 e1 ~ ~] [b1 ~ b1 b1 ~ b1 b1 ~ b1 b1 ~ ~]>",
  Storm: "<[g1 g1 ~ g1 ~ g1 g1 g1 ~ g1 ~ d2] [d1 d1 ~ d1 ~ d1 d1 d1 ~ d1 ~ a1] [e1 e1 ~ e1 ~ e1 e1 e1 ~ e1 ~ b1] [b1 b1 ~ b1 ~ b1 b1 b1 ~ b1 ~ f#2]>",
  Drift: "<[e1 ~ ~ e1 ~ ~] [d1 ~ d1 d1 ~ d1] c2*6 [b1*6 ~@2]>",
  Fall: "<[e1 ~ ~ ~ e1 e1 ~ ~ ~ ~ e1 ~] [e1 ~ ~ ~ e1 e1 ~ ~ ~ ~ e1 ~] [c2 ~ ~ ~ c2 c2 ~ ~ ~ ~ c2 ~] [b1 ~ ~ ~ b1 b1 ~ ~ ~ ~ b1 ~]>",
  Crown: "<[g1 ~ g1 ~ ~ g1 g1 ~ g1 ~ ~ d2] [d1 ~ ~ d1 ~ d1 d1 ~ ~ a1 d1 ~] [c2 ~ c2 ~ ~ c2 c2 ~ c2 ~ ~ g2] [b1 ~ ~ b1 ~ b1 b1 ~ ~ f#2 b1 ~]>",
})).s("ot_palm").clip(.84).velocity("[1.13 0.91 0.98 0.86]*4")).gain(1.22).orbit(BUS.guitar).postgain(1)

ring: pair(note(part({
  Wake: "<[a1 ~ ~ ~ ~ ~] [c2 ~ ~ ~ ~ ~] [e1 ~ ~ ~ ~ ~] [b1 ~ ~ ~ ~ ~]>",
  Storm: "<[g1@2 ~@4] [d1@2 ~@4] [e1@2 ~@4] [b1@2 ~@4]>",
  Fall: "<[~ ~ ~ e1 ~ ~] [~ ~ ~ e1 ~ ~] [~ ~ ~ c2 ~ ~] [~ ~ ~ b1 ~ ~]>",
  Crown: "<[g1 ~ ~ d2 ~ ~] [d1 ~ ~ a1 ~ ~] [c2 ~ ~ g2 ~ ~] [b1 ~ ~ f#2 ~ ~]>",
})).s("ot_ring")).gain(1.05).orbit(BUS.guitar).postgain(1)

bass: note(part({
  Glass: "<[e1@3 ~@3] [c2@3 ~@3] [a1@3 ~@3] [b1@3 ~@3]>",
  Orbit: "<[e1@2 e1 b1@3 e1@2 e1 b1@3] [c2@2 c2 g2@3 c2@2 c2 g2@3] [a1@2 a1 e2@3 a1@2 a1 e2@3] [b1@2 b1 f#2@3 b1@2 b1 f#2@3]>",
  Wake: "<[a1@2 e2 a1@2 e2] [c2@2 g2 c2@2 g2] [e1@2 b1 e1@2 b1] [b1@2 f#2 b1@2 f#2]>",
  Storm: "<[g1@2 g1 d2@2 g1] [d1@2 d1 a1@2 d1] [e1@2 e1 b1@2 e1] [b1@2 b1 f#2@2 b1]>",
  Hush: "<[c2@2 ~ ~ ~ ~] [g1@2 ~ ~ ~ ~] [a1@2 ~ ~ ~ ~] [b1@2 ~ ~ ~ ~]>",
  Drift: "<[e1 ~ b1 e1 ~ b1] [d1 ~ a1 d1 ~ a1] [c2 ~ g2 c2 ~ g2] [b1 ~ f#2 b1 ~ f#2]>",
  Fall: "<[e1@4 e1 e1 e1@3 ~ e1 ~] [e1@4 e1 e1 e1@3 ~ e1 ~] [c2@4 c2 c2 c2@3 ~ c2 ~] [b1@4 b1 b1 b1@3 ~ b1 ~]>",
  Crown: "<[g1@2 g1 d2@3 g1@2 g1 d2@3] [d1@2 d1 a1@3 d1@2 d1 a1@3] [c2@2 c2 g2@3 c2@2 c2 g2@3] [b1@2 b1 f#2@3 b1@2 b1 f#2@3]>",
})).s("ot_bass").clip(.95).gain(0.94).orbit(BUS.low).postgain(1)

drums: s(part({
  Return: "<[ot_kick ~ ~ ot_snare ~ ~] [ot_kick ~ ot_rimsnare ot_snare ~ ~] [ot_kick ~ ot_kick ot_snare ~ ot_tomhi] [ot_kick ot_tommid ot_tomlow ot_snare*3 ~ ~]>",
  Glass: "ot_kick ~ ~ ~ ot_rimsnare ~",
  Orbit: "<[ot_kick ~ ot_kick ot_snare ~ ot_kick ot_kick ~ ot_kick ot_snare ~ ot_kick] [ot_kick ~ ~ ot_snare ~ ot_kick ot_kick ~ ~ ot_snare ot_kick ~]>",
  Wake: "ot_kick ~ ot_kick ot_snare ~ ot_kick ot_kick ~ ot_kick ot_snare ot_tomhi ot_tommid",
  Storm: "ot_kick ot_kick ~ ot_snare ~ ot_kick ot_kick ot_kick ~ ot_snare ~ ot_kick",
  Hush: "~ ~ ~ ot_rimsnare ~ ~",
  Drift: "<[ot_kick ~ ~ ot_rimsnare ~ ~] [ot_kick ~ ot_snare ot_kick ~ ot_snare] [ot_kick ot_snare ot_snare ot_kick ot_snare ot_snare] [ot_tomhi*3 ot_tommid*3 ot_tomlow*3 ~]>",
  Fall: "ot_kick ~ ~ ~ ot_kick ot_kick ot_snare ~ ~ ~ ot_kick ~",
  Crown: "<[ot_kick ~ ot_kick ot_snare ~ ot_kick ot_kick ~ ot_kick ot_snare ~ ot_kick] [ot_kick ~ ~ ot_snare ~ ot_kick ot_kick ~ ~ ot_snare ot_kick ~]>",
})).velocity("[1 0.78 0.92 0.8]*4").gain(0.84).orbit(BUS.kit).postgain(1)

cymbals: s(part({
  Glass: "~ ~ ot_hat ~ ~ ot_hat",
  Orbit: "ot_hat ot_hat ot_halfhat ot_hat ot_hat ot_halfhat",
  Wake: "ot_bell ot_hat ot_hat ot_bell ot_hat ot_hat",
  Storm: "ot_crash ot_hat ot_halfhat ot_bell ot_hat ot_halfhat",
  Hush: "ot_hat ~ ~ ~ ~ ~", Drift: "ot_hat*6",
  Fall: "ot_china ~ ~ ot_bell ~ ~",
  Crown: "ot_crash ot_hat ot_bell ot_halfhat ot_hat ot_bell",
})).velocity("[1 0.78 0.92 0.8]*4").pan(.61).gain(0.17).orbit(BUS.highs).postgain(1)

pressure: s(part({
  Return: "<~ ~ [~ ~ ~ ~ ~ ot_tommid] [ot_tomlow ~ ~ ~ ~ ~]>",
  Glass: "~ ~ ~ ot_tomlow ~ ~",
  Orbit: "~ ot_kick ~ ~ ot_tomhi ~ ~ ot_kick ~ ~ ot_tommid ~",
  Wake: "~ ot_kick ~ ot_tomlow ~ ot_kick ~ ot_kick ~ ot_tomlow ~ ot_kick",
  Storm: "~ ot_kick ot_kick ~ ot_kick ~ ~ ot_kick ot_kick ~ ot_kick ot_tomhi",
  Hush: "~ ~ ot_tommid ~ ~ ot_tomlow", Drift: "~ ~ ot_tomlow ~ ~ ot_tomhi",
  Fall: "ot_tomlow ~ ~ ot_kick ~ ot_tommid",
  Crown: "ot_kick ~ ot_kick ot_tomhi ~ ot_kick ot_kick ~ ot_kick ot_tommid ~ ot_tomlow",
})).velocity("[1 0.78 0.92 0.8]*4").gain(0.69).orbit(BUS.rush).postgain(1)

scene: s('ot_scene').n(arrange(...FORM.map((name, i) => [4, pure(i)])))

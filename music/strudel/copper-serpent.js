setcpm(150 / 4)
samples('./audio/strudel.json')
const PACK = 'project://folder/overtime/'
const overtime = await fetch(PACK + 'overtime.mjs')
  .then((res) => res.text())
  .then((code) => import(URL.createObjectURL(new Blob([code], {type: 'text/javascript'}))))
  .then((pack) => pack.register(globalThis, PACK))

const FORM = ['Seed', 'Trace', 'Coil', 'Climb', 'Crest', 'Reply', 'Trace', 'Cut', 'Air', 'Spiral', 'Fuse', 'Jaw', 'Spark', 'Crest', 'Crown', 'Tail']
const SCENES = {menu: [1, 0, 0], drive: [0.83, 0.72, 0], final: [0.76, 0.82, 0.92]}
const dynamics = ['menu', 'drive', 'drive', 'drive', 'final', 'final', 'drive', 'drive', 'menu', 'drive', 'drive', 'final', 'drive', 'final', 'final', 'menu']
const part = (sections) => arrange(...FORM.map((name) => [4, sections[name] ?? silence]))
const BUS = {theme: 101, strings: 102, reply: 103, low: 104, guitar: 105, kit: 106, highs: 107, rush: 108, air: 109}
const bus = (orbit, kind, scale, weights, echo = 0) => ({orbit, kind, scale: [scale, .28], weights, echo, width: 1})
await overtime.mix({
  bpm: 150,
  buses: [
    bus(BUS.theme, 'solo', .64, [.57, .39, .25], 0.18),
    bus(BUS.strings, 'solo', .73, [.42, .07, 0], .22),
    bus(BUS.reply, 'solo', .54, [.19, .2, .22], .19),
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

sitar: note(part({
  Seed: "<[e4@3 [f4 e4] ~ b3 e4@2] [~ b3 [e4 f4] g#4@2 [a4 g#4] f4 e4] [f4@3 a4 c5@2 [b4 a4] f4] [e4@4 ~@2 b3 [d4 e4]]>",
  Trace: "<[e4 ~ b3 e4@2 f4 [g#4 a4] g#4] [a4@2 c5 b4 a4 ~ f4@2] [d4 ~ a4 d5@2 c5 [b4 a4] f4] [[f4 e4] b3 ~ e4@3 ~@2]>",
  Coil: "<[~ b4 ~ g#4 b4@2 [a4 g#4] e4] [~ a4 ~ f4 d4@2 f4 a4] [c5@3 b4 a4 f4 a4 c5] [b4@3 g#4 [a4 g#4] f4 e4@2]>",
  Climb: "<[a3 e4 a4 [g#4 a4] c5@3 b4] [a4 d4 f4 a4 d5@3 c5] [c5 a4 f4 a4 c5 f5 e5 c5] [b4@2 [c5 b4] g#4 e4@2 ~@2]>",
  Crest: "<[a4@2 e5@3 [d5 c5] b4 a4] [c5@3 a4 ~ f4 a4 c5] [d5@2 a4 c5 d5@2 [e5 d5] c5] [b4@3 [c5 b4] g#4 [a4 g#4] f4 e4]>",
  Reply: "<[a4@2 e5@3 [d5 c5] b4 a4] [d5@3 c5 [b4 a4] f4 d4@2] [f4 a4 c5@2 f5@2 [e5 d5] c5] [b4@2 g#4 f4 e4@3 ~]>",
  Cut: "<[e4@2 ~@4 [f4 e4] b3] [~@4 e4 [f4 e4] ~ b3] [f4@2 ~@3 a4 c5 [b4 a4]] [g#4@3 f4 e4@2 ~@2]>",
  Air: "<[~@2 a3 [b3 c4] e4@4] [~ [g#4 a4] b4 c5@3 b4 a4] [[a4 g#4] f4 ~ c4 f4@2 [g#4 a4] c5] [[c5 b4] g#4 e4@4 ~@2]>",
  Spiral: "<[d4 [e4 f4] a4 d5 ~ [e5 d5] c5 [b4 a4]] [a4 e5 [d5 c5] b4 a4 e4 [g#4 a4] b4] [c5 f5 [e5 d5] c5 [b4 a4] f4 [g#4 a4] c5] [b4 [c5 b4] g#4 [a4 g#4] f4 [g#4 f4] e4@2]>",
  Fuse: "<[f4@2 a4 c5 f5@3 e5] [d5@2 c5 a4 f4 a4 c5 d5] [e5 b4 g#4 e4 e5 b4 g#4 e4] [[e4 f4] g#4 b4 [a4 g#4] e4 ~@3]>",
  Jaw: "<[~@3 [e4 f4] e4 ~ b3 ~] [~@3 [e4 f4] e4 ~ b4 ~] [~@3 [a4 b4] c5 b4 a4 f4] [e4@3 ~@3 [b3 d4] e4]>",
  Spark: "<[~ a4 e4 a4 c5@3 b4] [~ a4 f4 a4 d5@3 c5] [~ f4 a4 c5 f5 e5 d5 c5] [b4@2 g#4 [a4 g#4] f4 e4 [f4 g#4] b4]>",
  Crown: "<[a4 c5 e5@2 a5@2 [g#5 f5] e5] [d5@3 a4 d5 [e5 d5] c5 a4] [f4 a4 [b4 c5] d5 f5@3 e5] [e5@3 b4 [c5 b4] g#4 [a4 g#4] e4]>",
  Tail: "<[a4@3 [g#4 a4] e4 ~@3] [f4@2 c4 a3 ~ f4 [g#4 a4] f4] [e4@3 b3 ~@4] [~@5 b3 [d4 e4] f4]>",
})).s("ot_guest2").velocity("[1.07 0.9 0.98 1.05 0.87 0.93 1.09 0.91]").pan(.47).gain(1.27).orbit(BUS.theme).postgain(1)

chip: note(part({
  Trace: "<[~@4 e5@2 ~@2] [~@4 c5@2 ~@2] [~@4 d5@2 ~@2] [~@2 b4 e5 ~@4]>",
  Coil: "<[e4@2 ~@6] [d4@2 ~@6] [f4@2 ~@6] [~@3 b4 ~@4]>",
  Crest: "<[~@2 c5@3 ~@3] [a4@3 ~@5] [~@2 f4 a4 ~@4] [g#4@3 ~@5]>",
  Reply: "<[~@6 e4 a4] [~@6 a4 d5] [~@6 c5 f5] [e5@4 ~@4]>",
  Jaw: "<[e3 e3 ~ ~ ~ ~ ~ ~] [e4 e4 ~ ~ ~ ~ ~ ~] [f4 f4 ~ ~ ~ ~ ~ ~] [~@4 b4 g#4 f4 ~]>",
  Crown: "<[e5@2 ~@2 e5@2 ~@2] [a4@2 ~@2 a4@2 ~@2] [c5@2 ~@2 c5@2 ~@2] [b4@3 ~@5]>",
})).s("ot_chip").n(2).pan(.58).gain(0.58).orbit(BUS.reply).postgain(1)

picking: note(part({
  Seed: "<~ [e3 ~ b2 ~ ~ b2 ~ ~] [f3 ~ c3 f3 ~ c3 ~ a3] [e3 ~ b2 ~ ~ ~ ~ ~]>",
  Trace: "<[e3 ~ b2 e3 ~ b2 ab3 b2] [f3 c3 ~ f3 ~ c3 ~ a3] [d3 ~ a2 d3 ~ a2 f3 a2] [e3 b2 ~ e3 ~ b2 ~ ab3]>",
  Coil: "<[e3 ~ b2 e3 ~ b2 ab3 b2] [d3 a2 ~ d3 ~ a2 ~ f3] [f3 ~ c3 f3 ~ c3 a3 c3] [e3 b2 ~ e3 ~ b2 ~ ab3]>",
  Climb: "<[a2 e3 c4 ~ e4 c4 a3 e3] [d3 a2 f3 ~ a3 f3 d3 a2] [f3 c3 a3 ~ c4 a3 f3 c3] [e3 b2 ab3 ~ b3 ab3 e3 b2]>",
  Reply: "<[a2 ~ e3 c4 ~ e3 a3 ~] [d3 ~ a2 f3 ~ a2 d3 ~] [f3 ~ c3 a3 ~ c3 f3 ~] [e3 ~ b2 ab3 ~ b2 e3 ~]>",
  Air: "<[a2 e3 ~ c4 ~ ~ a3 ~] [a2 e3 ~ c4 ~ ~ a3 ~] [f3 c3 ~ a3 ~ ~ f3 ~] [e3 b2 ~ ab3 ~ ~ e3 ~]>",
  Spiral: "<[d3 ~ a2 ~ f3 ~ a2 ~] [a2 ~ e3 ~ c4 ~ e3 ~] [f3 ~ c3 ~ a3 ~ c3 ~] [e3 ~ b2 ~ ab3 ~ b2 ~]>",
  Spark: "<[a2 e3 c4 ~ e4 c4 a3 e3] [d3 a2 f3 ~ a3 f3 d3 a2] [f3 c3 a3 ~ c4 a3 f3 c3] [e3 b2 ab3 ~ b3 ab3 e3 b2]>",
  Crown: "<[a2 e3 c4 e4] [d3 a2 f3 a3] [f3 c3 a3 c4] [e3 b2 ab3 b3]>",
  Tail: "<[a2 e3 c4 ~] [f3 c3 a3 ~] [e3 b2 ~ ~] ~>",
})).s("ot_clean").n(irand(3)).pan(.6).gain(0.72).orbit(BUS.strings).postgain(1)

chords: note(part({
  Seed: "<[e3,ab3,b2] [e3,ab3,b2] [f3,a2,c3] [e3,ab3,b2]>",
  Trace: "<[e3,ab3,b2] [f3,a2,c3] [d3,f3,a2] [e3,ab3,b2]>",
  Coil: "<[e3,ab3,b2] [d3,f3,a2] [f3,a2,c3] [e3,ab3,b2]>",
  Climb: "<[a2,c3,e3] [d3,f3,a2] [f3,a2,c3] [e3,ab3,b2]>",
  Crest: "<[a2,c3,e3] [f3,a2,c3] [d3,f3,a2] [e3,ab3,b2]>",
  Reply: "<[a2,c3,e3] [d3,f3,a2] [f3,a2,c3] [e3,ab3,b2]>",
  Cut: "<[e3,ab3,b2] [e3,ab3,b2] [f3,a2,c3] [e3,ab3,b2]>",
  Air: "<[a2,c3,e3] [a2,c3,e3] [f3,a2,c3] [e3,ab3,b2]>",
  Spiral: "<[d3,f3,a2] [a2,c3,e3] [f3,a2,c3] [e3,ab3,b2]>",
  Fuse: "<[f3,a2,c3] [d3,f3,a2] [e3,ab3,b2] [e3,ab3,b2]>",
  Jaw: "<[e3,ab3,b2] [e3,ab3,b2] [f3,a2,c3] [e3,ab3,b2]>",
  Spark: "<[a2,c3,e3] [d3,f3,a2] [f3,a2,c3] [e3,ab3,b2]>",
  Crown: "<[a2,c3,e3] [d3,f3,a2] [f3,a2,c3] [e3,ab3,b2]>",
  Tail: "<[a2,c3,e3] [f3,a2,c3] [e3,ab3,b2] [e3,ab3,b2]>",
})).s("ot_pad").pan(.42).gain(0.18).orbit(BUS.strings).postgain(1)

chikari: note(part({
  Seed: "<[~@4 b4 ~ e5 ~] [~@7 e5] [~@4 c5 ~ f5 ~] [~@4 b4 ~ e5 ~]>",
  Trace: "<[~ ~ ~ e5 ~ ~ b4 ~] [~ ~ ~ f5 ~ ~ c5 ~] [~ ~ ~ d5 ~ ~ a4 ~] [~ ~ ~ e5 ~ ~ b4 ~]>",
  Cut: "<[~@4 b4 ~ e5 ~] [~@6 b4 ~] [~@4 c5 ~ f5 ~] [~@4 b4 ~ e5 ~]>",
  Air: "<[a3 e4 a4 e5] [~ e4 a4 e5] [f3 c4 f4 c5] [e3 b3 e4 b4]>",
  Spiral: "<[~@3 d5 ~@3 d5] [~@3 e5 ~@3 e5] [~@3 f5 ~@3 f5] [~@3 e5 ~@3 e5]>",
  Tail: "<[~@4 e4 ~ a4 ~] [~@4 c4 ~ f4 ~] [~@4 b3 ~ e4 ~] [b3 ~ e4 ~ ~@4]>",
})).s("ot_sitar").pan(.68).gain(0.47).orbit(BUS.strings).postgain(1)

lowSitar: note(part({
  Seed: "<[e3@3 ~ b2@3 ~] [e3@3 ~ ~@4] [f3@2 ~@2 c3@2 ~@2] [e3@4 ~@4]>",
  Climb: "<[a3@3 ~ e3@3 ~] [d3@3 ~ a3@3 ~] [f3@3 ~ c4@3 ~] [e3@3 ~ b3 ~@3]>",
  Jaw: "<[e3 e3 ~@4 b3 ~] [e3 e3 ~@4 b3 ~] [f3 f3 ~@4 c4 ~] [e3@3 ~@5]>",
  Tail: "<[a3@4 ~@4] [f3@4 ~@4] [e3@4 ~@4] ~>",
})).s("ot_sitar").pan(.28).gain(0.57).orbit(BUS.strings).postgain(1)

air: s(part({
  Crest: "<subdrop ~ ~ ~>",
  Jaw: "<subdrop ~ ~ ~>",
  Crown: "<subdrop ~ ~ ~>",
  Climb: "<~ ~ ~ [~ ~ ~ ~ ~ swell150 ~ ~]>",
  Fuse: "<~ ~ ~ [~ ~ ~ ~ ~ swell150 ~ ~]>",
  Spark: "<~ ~ ~ [~ ~ ~ ~ ~ swell150 ~ ~]>",
})).gain(1.45).orbit(BUS.air).postgain(1)

riff: pair(note(part({
  Trace: "<[e1 ~ ~ e1 ~ ~ b1 ~ e1 ~ e1 ~ ~ b1 ~ ~] [f1 ~ ~ f1 ~ ~ c2 ~ ~ f1 ~ c2 f1 ~ f1 ~] [d1 ~ ~ d1 ~ ~ a1 ~ d1 ~ d1 ~ ~ a1 ~ ~] [e1 ~ ~ e1 ~ ~ b1 ~ ~ e1 ~ b1 e1 ~ e1 ~]>",
  Coil: "<[~ e1 ~ e1 ~ ~ b1 ~ e1 ~ ~ e1 ~ e1 e1 ~] [~ d1 ~ d1 ~ ~ a1 ~ d1 ~ ~ d1 ~ d1 d1 ~] [~ f1 ~ f1 ~ ~ c2 ~ f1 ~ ~ f1 ~ f1 f1 ~] [~ e1 ~ e1 ~ ~ b1 ~ e1 ~ ~ e1 ~ e1 e1 ~]>",
  Climb: "<[a1 ~ a1 ~ a1 a1 e2 ~] [d1 ~ d1 ~ d1 d1 a1 ~] [f1 ~ f1 ~ f1 f1 c2 ~] [e1 ~ e1 ~ e1 e1 b1 ~]>",
  Crest: "<[a1 ~ ~ a1 a1 ~ ~ e2 ~ a1 ~ a1 ~ ~ a1 ~] [f1 ~ f1 ~ ~ f1 f1 ~ c2 ~ f1 ~ ~ f1 ~ ~] [d1 ~ ~ d1 d1 ~ ~ a1 ~ d1 ~ d1 ~ ~ d1 ~] [e1 ~ e1 ~ ~ e1 e1 ~ b1 ~ e1 ~ ~ e1 ~ ~]>",
  Reply: "<[a1 ~ a1 a1 ~ a1 e2 ~] [d1 ~ d1 d1 ~ d1 a1 ~] [f1 ~ f1 f1 ~ f1 c2 ~] [e1 ~ e1 e1 ~ e1 b1 ~]>",
  Cut: "<[e1 e1 ~ ~ ~ ~ b1 ~ ~ ~ e1 ~ ~ ~ e1 ~] [e1 e1 ~ ~ ~ ~ b1 ~ ~ ~ e1 ~ ~ ~ e1 ~] [f1 f1 ~ ~ ~ ~ c2 ~ ~ ~ f1 ~ ~ ~ f1 ~] [e1 e1 ~ ~ ~ ~ b1 ~ ~ ~ e1 ~ ~ ~ e1 ~]>",
  Spiral: "<[~ ~ d1 ~ ~ ~ a1 ~] [~ ~ a1 ~ ~ ~ e2 ~] [~ ~ f1 ~ ~ ~ c2 ~] [~ ~ e1 ~ ~ ~ b1 ~]>",
  Fuse: "<[f1 ~ ~ ~ f1 ~ ~ ~] [d1 ~ d1 ~ d1 ~ d1 ~] [e1 e1 ~ e1 e1 ~ e1 ~] [e1 e1 e1 e1 e1 ~ ~ ~]>",
  Jaw: "<[e1 e1 ~ ~ ~ ~ e1 ~ ~ ~ e1 ~ b1 ~ ~ ~] [e1 e1 ~ ~ ~ ~ e1 ~ ~ e1 ~ ~ ~ e1 ~ ~] [f1 f1 ~ ~ ~ ~ f1 ~ ~ ~ f1 ~ c2 ~ ~ ~] [e1 e1 ~ ~ ~ ~ e1 ~ ~ e1 ~ ~ ~ e1 ~ ~]>",
  Spark: "<[a1 ~ ~ a1 ~ ~ e2 ~ a1 ~ a1 ~ ~ e2 ~ ~] [d1 ~ ~ d1 ~ ~ a1 ~ ~ d1 ~ a1 d1 ~ d1 ~] [f1 ~ ~ f1 ~ ~ c2 ~ f1 ~ f1 ~ ~ c2 ~ ~] [e1 ~ ~ e1 ~ ~ b1 ~ ~ e1 ~ b1 e1 ~ e1 ~]>",
  Crown: "<[a1 ~ ~ a1 a1 ~ ~ e2 ~ a1 ~ a1 ~ ~ a1 ~] [d1 ~ d1 ~ ~ d1 d1 ~ a1 ~ d1 ~ ~ d1 ~ ~] [f1 ~ ~ f1 f1 ~ ~ c2 ~ f1 ~ f1 ~ ~ f1 ~] [e1 ~ e1 ~ ~ e1 e1 ~ b1 ~ e1 ~ ~ e1 ~ ~]>",
})).s("ot_palm").clip(.84).velocity("[1.13 0.91 0.98 0.86]*4")).gain(1.22).orbit(BUS.guitar).postgain(1)

ring: pair(note(part({
  Coil: "<[e1@3 ~@5] [d1@3 ~@5] [f1@3 ~@5] [e1@3 ~@5]>",
  Climb: "<[a1@2 ~@6] [d1@2 ~@6] [f1@2 ~@6] [e1@2 ~@6]>",
  Crest: "<[a1@3 ~@5] [f1@3 ~@5] [d1@3 ~@5] [e1@3 ~@5]>",
  Reply: "<[a1@2 ~@2 e2@2 ~@2] [d1@2 ~@2 a1@2 ~@2] [f1@2 ~@2 c2@2 ~@2] [e1@2 ~@2 b1@2 ~@2]>",
  Jaw: "<[~ ~ ~ b1 ~ ~ ~ ~] [~ ~ ~ b1 ~ ~ ~ ~] [~ ~ ~ c2 ~ ~ ~ ~] [~ ~ ~ b1 ~ ~ ~ ~]>",
  Spark: "<[a1@3 ~@5] [d1@3 ~@5] [f1@3 ~@5] [e1@3 ~@5]>",
  Crown: "<[a1 ~ e2 ~] [d1 ~ a1 ~] [f1 ~ c2 ~] [e1 ~ b1 ~]>",
  Tail: "<[a1@2 ~@6] ~ ~ ~>",
})).s("ot_ring")).gain(1.05).orbit(BUS.guitar).postgain(1)

bass: note(part({
  Seed: "<[e1@4 ~@4] [e1@4 ~@4] [f1@4 ~@4] [e1@2 ~@6]>",
  Trace: "<[e1@3 e1@3 b1@2 e1@2 e1@3 b1@3] [f1@3 f1@3 c2@2 f1@2 f1@3 c2@3] [d1@3 d1@3 a1@2 d1@2 d1@3 a1@3] [e1@3 e1@3 b1@2 e1@2 e1@3 b1@3]>",
  Coil: "<[e1@2 e1 b1 e1@2 b1 e1] [d1@2 d1 a1 d1@2 a1 d1] [f1@2 f1 c2 f1@2 c2 f1] [e1@2 e1 b1 e1@2 b1 e1]>",
  Climb: "<[a1@3 e2 a1@3 e2] [d1@3 a1 d1@3 a1] [f1@3 c2 f1@3 c2] [e1@3 b1 e1@3 b1]>",
  Crest: "<[a1@3 a1 e2@3 a1] [f1@3 f1 c2@3 f1] [d1@3 d1 a1@3 d1] [e1@3 e1 b1@3 e1]>",
  Reply: "<[a1@3 e2 a1@3 e2] [d1@3 a1 d1@3 a1] [f1@3 c2 f1@3 c2] [e1@3 b1 e1@3 b1]>",
  Cut: "<[e1@3 ~@3 b1@2 e1@3 ~@5] [e1@3 ~@3 b1@2 e1@3 ~@5] [f1@3 ~@3 c2@2 f1@3 ~@5] [e1@3 ~@3 b1@2 e1@3 ~@5]>",
  Air: "<[a1@3 ~@5] [a1@3 ~@5] [f1@3 ~@5] [e1@3 ~@5]>",
  Spiral: "<[d1@2 ~@2 a1@2 ~@2] [a1@2 ~@2 e2@2 ~@2] [f1@2 ~@2 c2@2 ~@2] [e1@2 ~@2 b1@2 ~@2]>",
  Fuse: "<[f1@3 c2 f1@3 c2] [d1@2 d1@2 d1@2 a1@2] [e1 e1 e1 e1 e1 e1 e1 e1] [e1 e1 e1 e1 e1 ~ ~ ~]>",
  Jaw: "<[e1 e1@5 e1@4 e1@2 b1@4] [e1 e1@5 e1@4 e1@2 b1@4] [f1 f1@5 f1@4 f1@2 c2@4] [e1 e1@5 e1@4 e1@2 b1@4]>",
  Spark: "<[a1@3 a1@3 e2@2 a1@2 a1@3 e2@3] [d1@3 d1@3 a1@2 d1@2 d1@3 a1@3] [f1@3 f1@3 c2@2 f1@2 f1@3 c2@3] [e1@3 e1@3 b1@2 e1@2 e1@3 b1@3]>",
  Crown: "<[a1@3 e2 a1@3 e2] [d1@3 a1 d1@3 a1] [f1@3 c2 f1@3 c2] [e1@3 b1 e1@3 b1]>",
  Tail: "<[a1@3 ~@5] [f1@3 ~@5] [e1@3 ~@5] ~>",
})).s("ot_bass").clip(.95).gain(0.94).orbit(BUS.low).postgain(1)

drums: s(part({
  Seed: "<~ ~ [~ ~ ot_rimsnare ~] [~ ~ ~ ~ ~ ~ ot_tomlow ot_tommid]>",
  Trace: "<[ot_kick ~ ~ ot_kick ~ ~ ot_kick ~ ot_snare ~ ot_kick ~ ~ ot_kick ~ ~] [ot_kick ~ ~ ot_kick ~ ~ ot_kick ~ ot_snare ot_kick ~ ot_kick ot_kick ~ ot_kick ~]>",
  Coil: "~ ot_kick ~ ot_kick ot_snare ~ ot_kick ~ ot_kick ~ ~ ot_kick ot_snare ot_kick ot_kick ~",
  Climb: "ot_kick ~ ot_snare ~ ot_kick ot_kick ot_snare ot_kick",
  Crest: "<[ot_kick ~ ~ ot_kick ot_snare ~ ~ ot_kick ~ ot_kick ~ ot_kick ot_snare ~ ot_kick ~] [ot_kick ~ ot_kick ~ ot_snare ot_kick ot_kick ~ ot_kick ~ ot_kick ~ ot_snare ot_kick ~ ~]>",
  Reply: "ot_kick ~ ot_kick ot_kick ot_snare ~ ot_kick ~ ot_kick ~ ot_kick ~ ot_snare ot_kick ~ ot_kick",
  Cut: "ot_kick ot_kick ~ ~ ~ ~ ot_kick ~ ot_snare ~ ot_kick ~ ~ ~ ot_kick ~",
  Air: "<~ [~ ~ ~ ot_rimsnare] [~ ~ ot_rimsnare ~] [~ ~ ~ ot_tomlow]>",
  Spiral: "ot_kick ~ ot_rimsnare ~ ot_kick ~ ot_rimsnare ~",
  Fuse: "<[ot_kick ~ ot_snare ~] [ot_kick ot_snare ot_kick ot_snare] [ot_kick ot_snare ot_kick ot_snare ot_kick ot_snare ot_kick ot_snare] [ot_snare*4 ot_snare*4 ot_tomhi ot_tommid ot_tomlow ~ ~ ~]>",
  Jaw: "<[ot_kick ot_kick ~ ~ ~ ~ ot_kick ~ ot_snare ~ ot_kick ~ ot_kick ~ ~ ~] [ot_kick ot_kick ~ ~ ~ ~ ot_kick ~ ot_snare ot_kick ~ ~ ~ ot_kick ~ ~]>",
  Spark: "<[ot_kick ~ ~ ot_kick ~ ~ ot_kick ~ ot_snare ~ ot_kick ~ ~ ot_kick ~ ~] [ot_kick ~ ~ ot_kick ~ ~ ot_kick ~ ot_snare ot_kick ~ ot_kick ot_kick ~ ot_kick ~]>",
  Crown: "<[ot_kick ~ ~ ot_kick ot_snare ~ ~ ot_kick ~ ot_kick ~ ot_kick ot_snare ~ ot_kick ~] [ot_kick ~ ot_kick ~ ot_snare ot_kick ot_kick ~ ot_kick ~ ot_kick ~ ot_snare ot_kick ~ ~]>",
  Tail: "<[ot_kick ~ ot_snare ~] [ot_kick ~ ot_rimsnare ~] [ot_kick ~ ~ ~] ~>",
})).velocity("[1 0.78 0.92 0.8]*4").gain(0.85).orbit(BUS.kit).postgain(1)

cymbals: s(part({
  Trace: "ot_hat ot_hat ot_halfhat ot_hat ot_hat ot_hat ot_halfhat ot_hat",
  Coil: "ot_halfhat ot_hat ot_hat ot_hat ot_halfhat ot_hat ot_halfhat ot_hat",
  Climb: "ot_hat ot_hat ot_hat ot_halfhat",
  Crest: "ot_crash ot_hat ot_bell ot_hat ot_halfhat ot_hat ot_bell ot_hat",
  Reply: "ot_crash ot_hat ot_bell ot_hat ot_halfhat ot_hat ot_bell ot_hat",
  Cut: "ot_china ~ ~ ~",
  Spiral: "~ ot_hat ~ ot_hat",
  Fuse: "<ot_hat*8 ot_hat*8 ot_halfhat*8 [ot_halfhat ot_halfhat ~ ~]>",
  Jaw: "ot_china ~ ~ ~ ot_china ~ ~ ~",
  Spark: "ot_crash ot_hat ot_halfhat ot_hat ot_bell ot_hat ot_halfhat ot_hat",
  Crown: "ot_crash ot_hat ot_bell ot_hat ot_halfhat ot_hat ot_bell ot_hat",
  Tail: "<[ot_crash ~ ~ ~] ~ ~ ~>",
})).velocity("[1 0.78 0.92 0.8]*4").pan(.61).gain(0.17).orbit(BUS.highs).postgain(1)

pressure: s(part({
  Trace: "~ ~ ~ ~ ~ ~ ot_tomhi ot_tommid",
  Coil: "~ ~ ot_kick ~ ~ ot_kick ~ ~ ot_kick ~ ~ ot_tomhi ~ ~ ot_tommid ~",
  Climb: "~ ot_kick ~ ot_kick ~ ot_tomhi ot_tommid ot_tomlow",
  Crest: "~ ~ ot_kick ~ ~ ot_kick ~ ~ ot_kick ~ ~ ot_tomhi ~ ~ ot_tommid ~",
  Reply: "<[~ ot_kick ~ ~ ot_kick ~ ot_kick ~] [~ ot_kick ~ ~ ot_kick ~ ot_kick ~] [~ ot_kick ~ ~ ot_kick ~ ot_kick ~] [~ ot_kick ~ ot_tomhi ot_tomhi ot_tommid ot_tomlow ot_tomlow]>",
  Cut: "~ ~ ~ ot_tomhi ~ ~ ot_tomlow ~",
  Spiral: "~ ~ ot_tomlow ~ ~ ot_tomhi ~ ot_tommid",
  Fuse: "<~ ~ [~ ot_tommid ~ ot_tomlow] [~ ot_tomhi ot_tommid ot_tomlow]>",
  Jaw: "~ ~ ~ ~ ~ ~ ot_tomlow ~ ~ ~ ot_tomhi ~ ot_tommid ~ ~ ~",
  Spark: "~ ~ ot_kick ~ ~ ot_kick ~ ~ ot_kick ~ ~ ot_tomhi ~ ~ ot_tommid ~",
  Crown: "~ ot_kick ~ ot_kick ~ ot_kick ~ ot_kick ~ ot_kick ~ ot_kick ~ ot_tomhi ot_tommid ot_tomlow",
  Tail: "~",
})).velocity("[1 0.78 0.92 0.8]*4").gain(0.69).orbit(BUS.rush).postgain(1)

scene: s('ot_scene').n(arrange(...FORM.map((name, i) => [4, pure(i)])))

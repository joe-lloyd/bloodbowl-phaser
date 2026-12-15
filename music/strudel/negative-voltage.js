setcpm(128 / 4)
samples('./audio/voltage/strudel.json')
const PACK = 'project://folder/overtime/'
const overtime = await fetch(PACK + 'overtime.mjs')
  .then((res) => res.text())
  .then((code) => import(URL.createObjectURL(new Blob([code], {type: 'text/javascript'}))))
  .then((pack) => pack.register(globalThis, PACK))

const FORM = ['Latch', 'Circuit', 'Step', 'Climb', 'Clamp', 'Bite', 'Shred', 'Skid', 'Vacuum', 'Wake', 'Motor', 'Crank', 'Surge', 'Arc', 'Cut', 'Scatter', 'Lock', 'Over', 'Burn', 'Drain']
const SCENES = {menu: [1, 0, 0], drive: [0.83, 0.72, 0], final: [0.76, 0.82, 0.92]}
const dynamics = ['drive', 'drive', 'drive', 'drive', 'final', 'final', 'final', 'drive', 'menu', 'menu', 'drive', 'drive', 'final', 'final', 'drive', 'final', 'final', 'final', 'final', 'drive']
const part = (sections) => arrange(...FORM.map((name) => [4, sections[name] ? mini(sections[name]) : silence]))
const bars = (...patterns) => '<' + patterns.map((p) => '[' + p + ']').join(' ') + '>'
const BUS = {floor: 131, sub: 132, bite: 133, signal: 134, cut: 135, metal: 136, dust: 137}
await overtime.stage({
  bpm: 128,
  nodes: [
    {name: 'tear', inputs: [[BUS.bite, 1]], effects: [{echo: [[.019, .56, 'LR'], [.1171875, .15, 'swap']], band: [340, 6200]}]},
    {name: 'wire', inputs: [[BUS.signal, 1]], effects: [{echo: [[.3515625, .21, 'swap'], [.703125, .105, 'same'], [.012, .47, 'LR']], band: [405, 5800]}]},
    {name: 'space', inputs: [[BUS.dust, 1], [BUS.metal, .25]], effects: [{echo: [[.029, .33, 'RL'], [.058, .29, 'LR'], [.234375, .14, 'swap']], band: [290, 7600]}]},
    {name: 'menu', layer: 0, inputs: [[BUS.floor, .76], [BUS.sub, .91], ['tear', .68], ['wire', .58], ['space', .88], [BUS.cut, .28], [BUS.metal, .27]], effects: [{drive: 1.65, out: .34}]},
    {name: 'drive', layer: 1, inputs: [[BUS.floor, 1.18], [BUS.sub, .71], ['tear', .97], ['wire', .36], [BUS.cut, .82], [BUS.metal, .79], ['space', .31]], effects: [{drive: 1.56, out: .39}]},
    {name: 'final', layer: 2, inputs: [[BUS.floor, .44], [BUS.sub, .27], ['tear', .68], ['wire', 1], [BUS.cut, 1.23], [BUS.metal, .91], ['space', .37]], effects: [{drive: 1.8, out: .28}]},
  ],
  sections: dynamics.map((scene) => SCENES[scene]),
})

const hook = '~ f1@2 f1 ~ f1 gb1@2 ~ f1@2 c2 ~@2 b1 gb1'
const answer = '~ f1@2 f1 ~ f1 gb1@2 ~ f1@2 f1 ~ eb1@2 e1'
const motor = '~ f1@2 ~ ~ f1 f1 ~ ~ f1@2 ~ ~ c2 gb1 ~'
const floor = 'nvpiston*4'
const offbeat = '~ nvvent ~ nvvent ~ nvvent ~ nvvent'
const snap = '~ nvfracture ~ nvfracture'
const teeth = 'f1@2 ~ f1 ~@2 gb1@2 ~@3 c2@2 ~ b1 gb1'
const rise = 'f3@3 ~@3 gb3@2 ~@3 c4@3 ~@2'
const fall = '~@3 f3 ~@2 gb3@2 ~ f3@2 ~ eb3@2 e3@2'

current: note(part({
  Latch: bars('~ f1@5 ~@2', '~ f1@2 ~ ~ ~ gb1 ~', motor, '~ f1 f1 ~ ~ ~ c2 ~'),
  Circuit: bars(motor, motor, '~ gb1@2 ~ ~ gb1 gb1 ~ ~ gb1@2 ~ ~ b1 gb1 ~', answer),
  Step: bars(hook, motor, '~ f1@2 f1 ~ f1 gb1@2 ~ b1 ~ f1 ~ gb1@2 ~', answer),
  Climb: bars('~ db1@2 ~ ~ db1 eb1 ~', '~ eb1@2 ~ ~ eb1 e1 ~', '~ f1 f1 f1 ~ f1 f1 gb1', 'f1 f1 f1 ~ ~@4'),
  Clamp: bars(hook, answer, hook, '~ f1@2 f1 ~@2 ab1@2 ~ gb1 ~ c2 ~ f1@2 ~'),
  Bite: bars(hook, answer, '~ b1 ~ b1 ~ f1 gb1@2 ~ gb1@2 f1 ~ b1 f1 ~', '~ f1@2 f1 ~@2 f1 ~ ~ c2 b1 gb1 ~@4'),
  Shred: bars('~ f1@2 ~ ~ f1@2 b1 ~@2 f1@2 ~ f1 gb1 ~', '~ f1 ~ ~ f1 gb1 ~ c2', '~ f1@2 f1 ~@2 b1 ~ ~@2 gb1@3 ~ f1 ~', 'f1 ~ f1 ~ ~ gb1@2 ~'),
  Skid: bars('~ f1@2 ~ ~ f1 ~ c2', '~ f1@2 ~ gb1 ~ f1 ~', 'f1 ~ ~ f2 ~ gb1 f1 ~', 'f1@2 ~@6'),
  Vacuum: bars('f1@2 ~@6', '~', 'gb1@2 ~@6', '~@6 c2 b1'),
  Wake: bars('f1@3 ~@3 f1 ~', 'gb1@2 ~@4 b1 ~', 'db1@3 ~@3 eb1 ~', 'e1@2 ~@2 f1 ~ ~ ~'),
  Motor: bars('~ db1@2 db1 ~ ab1 ~ eb2 ~ db1@2 ~ ~ ab1 ~ ~', '~ eb1@2 eb1 ~ bb1 ~ f2 ~ eb1@2 ~ ~ e1 ~ ~', motor, answer),
  Crank: bars('~ db1@2 db1 ~ db1 ab1 ~', '~ eb1@2 eb1 ~ eb1 bb1 ~', '~ f1 f1 c2 ~ f1 f1 c2', '~ f1@2 ~ ~@4'),
  Surge: bars('~ db1@2 db1 ~ db1 eb1@2 ~ db1@2 ab1 ~ c2 b1 ~', '~ eb1@2 eb1 ~ eb1 e1@2 ~ eb1@2 bb1 ~ e1@2 ~', hook, answer),
  Arc: bars('~ db1 ~ db1 ~ ab1 db1 ~ ~ db1@2 eb1 ~ db1 ab1 ~', '~ eb1 ~ eb1 ~ bb1 eb1 ~ ~ eb1@2 e1 ~ eb1 bb1 ~', hook, '~ f1@2 f1 ~ f1 gb1@2 ~ f1 ~ ~ c2 ~ ~ ~'),
  Cut: bars('~ f1 ~ gb1 ~ f1 ~ ~', 'f1@2 ~ ~ ~ c2 ~ ~', '~ f1@2 ~ ~ gb1@2 ~', '~ ~ f1 ~ ~ ~ f1 ~'),
  Scatter: bars('~ f1@2 f1 ~ f1 ~ gb1 ~ ~ b1 ~ ~ gb1 f1 ~', '~ f1 f1 ~ ~ b1@2 ~', 'f1 ~ ~ f1 ~ ~ gb1 ~ ~ f1 ~ ~ c2 b1 gb1 ~', 'f1 f1 f1 ~ ~@4'),
  Lock: bars(hook, answer, hook, '~ f1@2 f1 ~ f1 gb1@2 ~ f1@2 ~ b1 ~ ~ ~'),
  Over: bars('~ db1@2 db1 ~ db1 eb1@2 ~ db1@2 ab1 ~ db1 eb1 ~', '~ eb1@2 eb1 ~ eb1 e1@2 ~ eb1@2 bb1 ~ eb1 e1 ~', hook, answer),
  Burn: bars(hook, '~ f1@2 f1 ~ f1 gb1@2 ~ b1@2 f1 ~ eb1@2 e1', '~ f1 ~ f1 ~ f1 gb1 ~ ~ f1 ~ f1 ~ b1 f1 ~', 'f1 f1 ~ gb1 ~ ~ f1 ~ ~ ~ f1@2 ~@4'),
  Drain: bars(motor, '~ f1@2 ~ ~ f1 ~ ~', '~ f1@2 ~ ~ ~ ~ ~', 'f1@2 ~@6'),
})).s("nvcrush").clip(.9).release(.013).gain(0.99).orbit(BUS.sub).postgain(1)

jaw: note(part({
  Latch: bars('f1@5 ~@11', '~@6 gb1@2 ~@8', '~ f1 ~ ~ ~ f1 ~ ~', '~@3 f1 ~@4'),
  Circuit: bars('f1@3 ~@5 ~@3 c2 ~@4', '~@6 gb1@2 ~@8', 'gb1@3 ~@5 ~@3 b1 ~@4', '~@6 gb1@2 ~@5 eb1@2 e1'),
  Step: bars(teeth, '~@3 f1 ~@2 gb1@2 ~ f1@2 ~@5', teeth, '~@3 f1 ~@2 gb1@2 ~@5 eb1@2 e1'),
  Climb: bars('db1@2 ~ ab1 ~@4', 'eb1@2 ~ bb1 ~@4', 'f1 ~ f1 ~ f1 ~ f1 ~', 'f1 f1 f1 ~ ~@4'),
  Clamp: bars(teeth, 'f1@2 ~ f1 ~@2 gb1@2 ~ f1@2 ~ ~ eb1@2 e1', teeth, '~@3 f1 ~@2 ab1@2 ~ gb1 ~ c2 ~ f1@2 ~'),
  Bite: bars(teeth, 'f1@2 ~ f1 ~@2 gb1@2 ~@5 [eb1 eb1] ~ e1', 'b1 ~ ~ b1 ~ f1 gb1@2 ~@3 f1 ~ b1 f1 ~', 'f1@2 ~ f1 ~@2 f1 ~ ~ c2 b1 gb1 ~@4'),
  Shred: bars('~@3 f1 ~@3 b1 ~@2 f1 ~@2 [f1 f1] gb1 ~', 'f1 ~ ~ ~ f1 gb1 ~ c2'),
  Skid: bars('f1@3 ~ ~@2 c2 ~', '~@4 gb1 ~ f1 ~', 'f1 ~ ~ f2 ~ gb1 f1 ~', 'f1@2 ~@6'),
  Vacuum: bars('~', '~', '~', '~@6 c2 b1'),
  Wake: bars('~@6 f1 ~', '~@6 b1 ~', '~@6 eb1 ~', 'e1@2 ~@6'),
  Motor: bars('db1@3 ~ ~@3 eb2 ~@8', 'eb1@3 ~ ~@3 f2 ~@8', 'f1@2 ~@4 gb1@2 ~@8', 'f1@3 ~@5 ~@5 eb1@2 e1'),
  Crank: bars('db1 ~ ~ db1 ~ ~ ab1 ~', 'eb1 ~ ~ eb1 ~ ~ bb1 ~', 'f1 ~ ~ c2 ~ ~ f1 ~', 'f1@3 ~@5'),
  Surge: bars('db1@2 ~ db1 ~@2 eb1@2 ~@3 ab1 ~ c2 b1 ~', 'eb1@2 ~ eb1 ~@2 e1@2 ~@3 bb1 ~ e1@2 ~', teeth, '~@3 f1 ~@2 gb1@2 ~ f1@2 ~ ~ eb1@2 e1'),
  Arc: bars('db1@2 ~ db1 ~ ab1 ~@5 eb1 ~ db1 ab1 ~', 'eb1@2 ~ eb1 ~ bb1 ~@5 e1 ~ eb1 bb1 ~', teeth, 'f1@2 ~ f1 ~@2 gb1@2 ~ f1 ~ ~ c2 ~ ~ ~'),
  Cut: bars('f1 ~ ~ gb1 ~ ~ ~ ~', '[f1 f1] ~ ~ ~ ~ c2 ~ ~', '~@5 [gb1 gb1] ~ ~', '~ ~ f1 ~ ~ ~ f1 ~'),
  Scatter: bars('~@3 f1 ~ f1 ~ gb1 ~ ~ b1 ~ ~ gb1 f1 ~', 'f1 ~ [f1 f1] ~ ~ b1@2 ~', 'f1 ~ ~ f1 ~ ~ gb1 ~ ~ f1 ~ ~ c2 b1 gb1 ~', 'f1 f1 f1 ~ ~@4'),
  Lock: bars(teeth, 'f1@2 ~ f1 ~@2 gb1@2 ~ f1@2 ~ ~ eb1@2 e1', teeth, 'f1@2 ~ f1 ~@2 gb1@2 ~ f1@2 ~ b1 ~ ~ ~'),
  Over: bars('db1@2 ~ db1 ~@2 eb1@2 ~@3 ab1 ~ db1 eb1 ~', 'eb1@2 ~ eb1 ~@2 e1@2 ~@3 bb1 ~ eb1 e1 ~', teeth, '~@3 f1 ~@2 gb1@2 ~ f1@2 ~ ~ eb1@2 e1'),
  Burn: bars(teeth, 'f1@2 ~ f1 ~@2 gb1@2 ~ b1@2 f1 ~ eb1@2 e1', 'f1 ~ ~ f1 ~ f1 gb1 ~ ~ f1 ~ f1 ~ b1 f1 ~', 'f1 f1 ~ gb1 ~ ~ f1 ~ ~ ~ f1@2 ~@4'),
  Drain: bars('~@3 f1 ~@4', '~@6 f1 ~', '~', '~'),
})).s("nvjaw").clip(.79).release(.009).pan(.38).gain(0.76).orbit(BUS.bite).postgain(1)

signal: note(part({
  Latch: bars('~@7 b3', '~', '~', '~@6 c4 b3'),
  Circuit: bars('~', '~@6 gb3 ~', '~', '~@5 c4 b3 ~'),
  Step: bars('~@6 c4@2', '~@3 b3 ~@4', '~@6 c4@2', '~@4 b3 ~ gb3@2'),
  Climb: bars('ab3@2 ~@6', 'bb3@2 ~@6', 'c4@4 ~@4', '~'),
  Clamp: bars(rise, fall, rise, 'b3@2 ~@2 ab3 ~ gb3 f3'),
  Bite: bars(rise, '~@3 f3 ~@2 gb3@2 ~@2 f3@2 ~@2 [eb3 e3] ~', 'b3@3 ~@3 gb3@2 ~@6 f3 ~', '~@4 c4 b3 ~ ~'),
  Shred: bars('~@6 gb3 ~', '~@5 f3 ~ ~', '~@6 gb3 ~', '~'),
  Skid: bars('b3 ~ ~ ~ ~ ~ c4 ~', '~@4 gb3 ~ ~ ~', 'f4 ~ ~ ~ ~ ~ f3 ~', '~'),
  Vacuum: bars('~', '~@6 c4@2', 'b3@4 ~@4', '~'),
  Wake: bars('~@4 f3@4', '~@4 gb3@4', '~@4 ab3@4', 'c4@3 ~@5'),
  Motor: bars('~@3 ab3 ~ ~ c4 ~', '~@3 bb3 ~ ~ f4 ~', '~@3 f4@2 ~ ~ ~', '~@6 eb4 e4'),
  Crank: bars('ab3@3 ~ c4@2 ~ ~', 'bb3@3 ~ db4@2 ~ ~', 'c4@3 ~ f4@2 ~ ~', 'gb4@2 ~@6'),
  Surge: bars('f4@3 ~ c4@2 ~ ab3', 'bb3@2 ~@2 gb3 ~ eb3 e3', rise, fall),
  Arc: bars('f4@3 ~ c4@2 ~ ab3', 'bb3@2 ~@2 db4 ~ eb4 e4', 'f4@3 ~ c4 ~ b3@2', 'gb3@2 ~ ~ f3 ~ ~ ~'),
  Cut: bars('~', '~@5 c4 ~ ~', '~', '~@2 f4 ~@5'),
  Scatter: bars('~@5 b3 ~ ~', '~', 'f3 ~ ~ f3 ~ ~ gb3 ~ ~ f3 ~@5 ~', '~'),
  Lock: bars(rise, fall, rise, 'f3@2 ~@2 gb3 ~ b3 ~'),
  Over: bars('f4@3 ~ c4@2 ~ ab3', 'bb3@2 ~@2 db4 ~ eb4 e4', rise, fall),
  Burn: bars(rise, 'b3@2 ~ gb3 ~ f3 eb3 e3', 'f4@3 ~ c4 ~ b3@2', 'f3 ~ ~ gb3 ~ ~ f3 ~ ~ ~ f3@2 ~@4'),
  Drain: bars('~', '~@6 b3 ~', '~', '~'),
})).s("nvhowl").clip(.9).release(.046).pan(.68).gain(0.8).orbit(BUS.signal).postgain(1)

relay: note(part({
  Latch: bars('~', '~@5 f4 ~ ~', '~', '~@5 [f5 f4] ~ ~'),
  Circuit: bars('~ f4 ~ ~ ~ ~ c5 ~', '~ gb4 ~ ~ ~ ~ b4 ~'),
  Step: bars('~ f4 ~ ~ c5 ~ ~ ~', '~ gb4 ~ ~ b4 ~ [gb4 f4] ~'),
  Climb: bars('~ ab4 ~ c5 ~ ab4 ~ c5', '~ bb4 ~ db5 ~ bb4 ~ db5', '~ c5 ~ e5 ~ c5 ~ e5', '[f5 f5] f5 [f5 f5 f5] ~ ~@4'),
  Clamp: bars('~@5 f4 ~ ~', '~@5 [f5 f4] ~ ~'),
  Bite: bars('~@5 f4 ~ ~', '~@5 [f5 f4] ~ ~', '~ [b4 b4] ~ [f5 gb5] ~ ~ ~ ~', '~'),
  Shred: bars('~ f4 ~ c5 ~ ~ [f4 f4] ~', '~ ~ gb4 ~ [gb4 f5] ~ ~ b4'),
  Skid: bars('~@5 f5 ~ ~', '~@3 gb4 ~ ~ ~ ~', '~ [f4 f5] ~ ~ [gb4 f5] ~ ~ ~', '~'),
  Vacuum: bars('~@6 f4@2', '~@5 [gb4 f4] ~ ~', '~@6 f4@2', '~@2 [gb4 f4] ~ ~@4'),
  Wake: bars('~ f4 ~ c5 ~ ~ [gb4 f4] ~', '~ gb4 ~ b4 ~ ~ [gb4 f4] ~'),
  Motor: bars('f4 ~ c5 ~ ab4 ~ c5 ~', 'gb4 ~ bb4 ~ db5 ~ bb4 ~', 'f4 ~ c5 ~ b4 ~ c5 ~', 'gb4 ~ b4 ~ c5 ~ gb4 e4'),
  Crank: bars('f4 ab4 c5 ab4 f4 ab4 c5 ab4', 'gb4 bb4 db5 bb4 gb4 bb4 db5 bb4', 'f4 c5 b4 c5 f4 c5 b4 c5', 'f5 ~ ~ ~ ~@4'),
  Surge: bars('~ c5 ~ ~ f4 ~ ~ c5', '~ db5 ~ ~ gb4 ~ ~ bb4', '~@5 f4 ~ ~', '~@5 [f5 f4] ~ ~'),
  Arc: bars('~ c5 ~ ~ [f4 ab4] ~ ~ c5', '~ db5 ~ ~ [gb4 bb4] ~ ~ bb4', '~ f4 ~ ~ ~ [c5 b4] ~ ~', '~'),
  Cut: bars('~ f4 ~ gb4 ~ ~ ~ ~', '~ ~ ~ f5 ~ ~ ~ ~', '~ f4 ~ gb4 ~ ~ [gb4 f4] ~', '~ f5 ~ ~ [f4 f5 f4] ~ ~ ~'),
  Scatter: bars('f4 ~ ~ b4 ~ ~ f5 ~', '~ [f4 f5] ~ ~ ~ [b4 b4] ~ ~', '~ f4 ~ ~ c5 ~ ~ ~', '~@7 [f5 f4]'),
  Lock: bars('~ f4 ~ c5 ~ ~ [f4 f4] ~', '~ ~ gb4 ~ [gb4 f5] ~ ~ b4'),
  Over: bars('~ c5 ~ ~ f4 ~ ~ c5', '~ db5 ~ ~ gb4 ~ ~ bb4', '~ f4 ~ ~ c5 ~ ~ ~', '~ gb4 ~ ~ b4 ~ [gb4 f4] ~'),
  Burn: bars('~ f4 ~ ~ c5 ~ ~ ~', '~ gb4 ~ ~ b4 ~ [gb4 f4] ~', 'f4 f5 ~ f4 f5 ~ gb4 gb5', '~'),
  Drain: bars('~ f4 ~ ~ ~ ~ c5 ~', '~ gb4 ~ ~ ~ ~ b4 ~', '~@4 f4 ~ ~ ~', '~'),
})).s("nvrelay").clip(.65).pan("[.31 .66 .32 .69 .63 .35 .6 .29]").gain(0.56).orbit(BUS.signal).postgain(1)

piston: s(part({
  Latch: bars('nvpiston ~ ~ ~', 'nvpiston ~ ~ ~', 'nvpiston ~ nvpiston ~', 'nvpiston ~ nvpiston ~ ~ nvpiston ~ ~'),
  Circuit: bars(floor, floor, floor, 'nvpiston ~ nvpiston ~ nvpiston nvpiston nvpiston ~'),
  Step: bars(floor, floor, floor, 'nvpiston ~ nvpiston ~ nvpiston ~ nvpiston nvpiston'),
  Climb: bars(floor, floor, 'nvpiston ~ nvpiston ~ nvpiston nvpiston nvpiston nvpiston', 'nvpiston nvpiston nvpiston ~ ~@4'),
  Clamp: bars(floor, floor, floor, 'nvpiston ~ nvpiston nvpiston nvpiston ~ nvpiston ~'),
  Bite: bars(floor, floor, 'nvpiston ~ nvpiston ~ nvpiston ~ nvpiston nvpiston', 'nvpiston ~ nvpiston ~ nvpiston nvpiston ~ ~'),
  Shred: bars('nvpiston ~ ~ nvpiston ~ ~ nvpiston ~ ~ ~ nvpiston ~ ~ nvpiston ~ ~', 'nvpiston ~ nvpiston ~ ~ ~ ~ nvpiston ~ nvpiston ~ ~ ~ ~ nvpiston ~', 'nvpiston ~ ~ nvpiston ~ ~ nvpiston ~ ~ ~ nvpiston ~ ~ nvpiston ~ ~', 'nvpiston ~ nvpiston ~ ~ nvpiston ~ ~'),
  Skid: bars('nvpiston ~ ~ nvpiston ~ ~ nvpiston ~ ~ nvpiston ~ ~ ~ nvpiston ~ ~', 'nvpiston ~ nvpiston ~ ~ ~ nvpiston ~ ~ ~ nvpiston ~ ~ ~ nvpiston ~', 'nvpiston ~ ~ nvpiston ~ ~ nvpiston ~ ~ ~ nvpiston ~ nvpiston ~ nvpiston ~', 'nvpiston ~ ~ ~'),
  Vacuum: bars('nvpiston ~ ~ ~', '~', 'nvpiston ~ ~ ~', '~'),
  Wake: bars('nvpiston ~ ~ ~', 'nvpiston ~ ~ ~', 'nvpiston ~ nvpiston ~', 'nvpiston ~ nvpiston ~ ~ ~ ~ ~'),
  Motor: bars(floor, floor, floor, 'nvpiston ~ nvpiston ~ nvpiston nvpiston nvpiston ~'),
  Crank: bars(floor, floor, 'nvpiston ~ nvpiston ~ nvpiston nvpiston nvpiston nvpiston', 'nvpiston ~ ~ ~'),
  Surge: bars(floor, floor, floor, 'nvpiston ~ nvpiston nvpiston nvpiston ~ nvpiston ~'),
  Arc: bars(floor, floor, floor, 'nvpiston ~ nvpiston ~ nvpiston ~ nvpiston ~'),
  Cut: bars('nvpiston ~ ~ nvpiston ~ ~ ~ nvpiston nvpiston ~ ~ ~ ~ nvpiston ~ ~', 'nvpiston ~ nvpiston ~ ~ ~ nvpiston ~ ~ ~ nvpiston ~ ~ ~ ~ nvpiston', 'nvpiston ~ ~ nvpiston ~ ~ ~ nvpiston nvpiston ~ ~ ~ ~ ~ nvpiston ~', '~ ~ nvpiston ~ ~ ~ nvpiston ~'),
  Scatter: bars('nvpiston ~ ~ nvpiston ~ ~ nvpiston ~ ~ nvpiston ~ ~ ~ nvpiston ~ ~', 'nvpiston ~ nvpiston ~ ~ ~ nvpiston ~ ~ ~ nvpiston ~ ~ ~ nvpiston ~', 'nvpiston ~ ~ nvpiston ~ ~ nvpiston ~ ~ nvpiston ~ ~ nvpiston ~ nvpiston ~', 'nvpiston nvpiston nvpiston ~ ~@4'),
  Lock: bars(floor, floor, 'nvpiston ~ nvpiston ~ nvpiston nvpiston nvpiston ~', 'nvpiston ~ nvpiston ~ nvpiston ~ nvpiston ~'),
  Over: bars(floor, floor, floor, 'nvpiston ~ nvpiston nvpiston nvpiston ~ nvpiston ~'),
  Burn: bars(floor, floor, 'nvpiston ~ nvpiston nvpiston nvpiston ~ nvpiston nvpiston', 'nvpiston nvpiston ~ nvpiston ~ ~ nvpiston ~ ~ ~ nvpiston@2 ~@4'),
  Drain: bars(floor, 'nvpiston ~ nvpiston ~', 'nvpiston ~ ~ ~', 'nvpiston ~ ~ ~'),
})).clip(1.02).release(.024).gain(0.99).orbit(BUS.floor).postgain(1)

fracture: s(part({
  Latch: bars('~', '~', '~ ~ nvfracture ~', '~ ~ nvfracture ~ ~ ~ nvfracture ~'),
  Circuit: snap,
  Step: bars(snap, snap, snap, '~ ~ nvfracture ~ ~ ~ nvfracture [~ nvfracture]'),
  Climb: bars(snap, snap, 'nvfracture*4', 'nvfracture nvfracture nvfracture ~ ~@4'),
  Clamp: snap,
  Bite: bars(snap, snap, snap, '~ ~ nvfracture ~ ~ nvfracture ~ ~'),
  Shred: bars(snap, '~@4 nvfracture ~@6 nvfracture ~@3 nvfracture', snap, '~ ~ nvfracture ~ ~ ~ nvfracture [nvfracture nvfracture]'),
  Skid: bars(snap, '~ ~ nvfracture ~ ~ nvfracture ~ ~', '~@4 nvfracture ~ ~ ~ ~ nvfracture ~ ~ ~ nvfracture ~ nvfracture', 'nvfracture ~ ~ ~'),
  Wake: bars('~', '~', '~ ~ nvfracture ~', '~ ~ nvfracture ~'),
  Motor: snap,
  Crank: bars(snap, 'nvfracture*4', 'nvfracture*8', 'nvfracture ~ ~ ~'),
  Surge: snap,
  Arc: bars(snap, snap, snap, '~ ~ nvfracture ~ ~ ~ nvfracture ~'),
  Cut: bars('~@4 nvfracture ~@6 nvfracture ~@3 nvfracture', '~ ~ nvfracture ~ ~ ~ nvfracture ~', snap, '~ nvfracture ~ ~ ~ nvfracture ~ [nvfracture nvfracture]'),
  Scatter: bars(snap, '~ ~ nvfracture ~ ~ nvfracture ~ ~', '~@4 nvfracture ~ ~ ~ ~ ~ nvfracture ~ ~ nvfracture ~ nvfracture', 'nvfracture nvfracture nvfracture ~ ~@4'),
  Lock: snap,
  Over: snap,
  Burn: bars(snap, snap, snap, '~ ~ ~ nvfracture ~ ~ nvfracture ~ ~ ~ nvfracture@2 ~@4'),
  Drain: bars(snap, '~ ~ nvfracture ~', '~', '~'),
})).release(.027).pan(.52).gain(0.76).orbit(BUS.floor).postgain(1)

splinters: s(part({
  Latch: bars('~', '~', '~', '~@12 nvrivet [nvrivet nvrivet] ~ [nvfracture nvfracture]'),
  Circuit: bars('~', '~@7 nvrivet', '~', '~@5 [nvrivet nvrivet] ~ nvrivet'),
  Step: bars('~', '~@7 [nvrivet nvrivet]', '~@3 nvrivet ~@4', '~@5 [nvfracture nvfracture nvfracture] ~ nvrivet'),
  Climb: bars('~', '~ ~ ~ nvrivet ~ nvrivet ~ nvrivet', '~ nvfracture ~ [nvfracture nvfracture] ~ nvfracture ~ [nvfracture nvfracture]', '~ [nvfracture nvfracture nvfracture] nvfracture ~ ~@4'),
  Clamp: bars('~ ~ ~ nvrivet ~ ~ ~ nvrivet', '~@5 [nvrivet nvrivet] ~ [nvfracture nvfracture]'),
  Bite: bars('~@7 [nvfracture nvfracture]', '~ ~ ~ nvrivet ~ [nvrivet nvrivet] ~ nvrivet', '~@3 [nvfracture nvfracture nvfracture] ~ ~ ~ nvrivet', '~@4 [nvfracture nvfracture] ~ ~ ~'),
  Shred: bars('~ nvrivet ~ ~ ~ [nvfracture nvfracture] ~ nvfracture ~ nvrivet ~ ~ ~ ~ [nvrivet nvrivet] nvfracture', '~ ~ ~ nvrivet ~ ~ nvfracture ~ [nvfracture nvfracture nvfracture] ~ ~ ~ nvfracture ~ nvrivet ~', '~ nvrivet ~ ~ ~ nvfracture ~ [nvfracture nvfracture nvfracture] ~ nvrivet ~ ~ ~ ~ nvfracture nvrivet', '~ [nvfracture nvfracture] ~ nvrivet ~ nvfracture ~ [nvrivet nvrivet nvrivet]'),
  Skid: bars('~ nvrivet ~ ~ ~ [nvfracture nvfracture] ~ nvfracture ~ nvrivet ~ ~ ~ nvfracture ~ [nvfracture nvfracture]', '~ [nvrivet nvrivet] ~ nvfracture ~ ~ [nvfracture nvfracture] ~', '~ [nvfracture nvfracture] nvrivet ~ ~ [nvrivet nvrivet] nvfracture ~ [nvfracture nvfracture] ~ nvrivet ~ nvfracture ~ [nvfracture nvfracture] ~', '~'),
  Motor: bars('~@3 nvrivet ~ ~ ~ nvrivet', '~@5 [nvfracture nvfracture] ~ nvrivet'),
  Crank: bars('~ nvrivet ~ nvrivet ~ nvrivet ~ nvrivet', '~ [nvfracture nvfracture] ~ nvfracture ~ nvfracture ~ [nvfracture nvfracture]', '[nvfracture nvfracture]*8', '~'),
  Surge: bars('~@7 [nvfracture nvfracture]', '~ ~ ~ nvrivet ~ ~ ~ nvrivet'),
  Arc: bars('~ nvrivet ~ nvrivet ~ nvrivet ~ nvrivet', '~ ~ ~ [nvfracture nvfracture nvfracture] ~ ~ ~ nvrivet', '~ nvrivet ~ nvrivet ~ nvrivet ~ [nvfracture nvfracture]', '~@3 nvrivet ~ [nvfracture nvfracture] ~ ~'),
  Cut: bars('~ [nvrivet nvrivet] ~ ~ ~ [nvfracture nvfracture] ~ ~ ~ nvrivet ~ ~ nvfracture ~ nvrivet ~', '~ nvrivet ~ [nvfracture nvfracture] ~ nvfracture ~ nvrivet [nvfracture nvfracture] nvrivet ~ nvrivet ~ ~ [nvfracture nvfracture nvfracture] ~', '~ [nvfracture nvfracture] ~ ~ ~ [nvrivet nvrivet] ~ nvfracture ~ nvrivet ~ ~ ~ nvfracture ~ [nvfracture nvfracture]', '[nvfracture nvfracture nvfracture] ~ [nvrivet nvrivet] ~ [nvfracture nvfracture nvfracture] ~ nvrivet ~'),
  Scatter: bars('~ nvrivet ~ [nvfracture nvfracture] ~ nvfracture ~ [nvrivet nvrivet] ~ ~ [nvfracture nvfracture] nvfracture ~ nvfracture [nvrivet nvrivet nvrivet] ~', '~ [nvfracture nvfracture] ~ nvrivet ~ nvfracture nvrivet ~ [nvfracture nvfracture nvfracture] ~ ~ ~ nvfracture ~ [nvfracture nvfracture] nvrivet', '~ nvfracture nvrivet ~ ~ [nvfracture nvfracture] nvrivet ~ [nvrivet nvrivet] ~ ~ nvfracture ~ ~ [nvfracture nvfracture] ~', '[nvfracture nvfracture] nvfracture [nvfracture nvfracture nvfracture] ~ ~@4'),
  Lock: bars('~ nvrivet ~ nvrivet ~ nvrivet ~ [nvfracture nvfracture]', '~ nvrivet ~ [nvfracture nvfracture nvfracture] ~ nvfracture ~ nvrivet'),
  Over: bars('~ nvrivet ~ nvrivet ~ nvrivet ~ [nvfracture nvfracture]', '~ [nvrivet nvrivet] ~ nvrivet ~ [nvfracture nvfracture] ~ nvrivet'),
  Burn: bars('~ nvrivet ~ [nvfracture nvfracture] ~ nvrivet ~ [nvfracture nvfracture nvfracture]', '~ [nvfracture nvfracture] ~ nvfracture ~ [nvrivet nvrivet] ~ nvfracture', '[nvfracture nvfracture] ~ nvrivet [nvfracture nvfracture] ~ nvrivet [nvfracture nvfracture] ~', '~'),
  Drain: bars('~@5 [nvrivet nvrivet] ~ nvrivet', '~', '~', '~'),
})).speed("[1.37 .82 1.65 1.12 .89 1.48 1.15 .74]*2").velocity("[.64 .83 .47 1]*4").clip(.78).pan("[.69 .33 .61 .42]*2").gain(0.52).orbit(BUS.cut).postgain(1)

vents: s(part({
  Latch: bars('~', '~', '~ nvvent ~ nvvent', '~ nvvent ~ ~'),
  Circuit: offbeat,
  Step: offbeat,
  Climb: bars(offbeat, offbeat, 'nvvent*4', '~'),
  Clamp: offbeat,
  Bite: bars(offbeat, offbeat, offbeat, '~ nvvent ~ nvvent ~ nvvent ~ ~'),
  Shred: bars('~ nvvent ~ ~ ~ nvvent ~ nvvent', '~ nvvent ~ nvvent ~ ~ nvvent ~'),
  Skid: bars('~ nvvent ~ ~ ~ nvvent ~ nvvent', '~ nvvent ~ nvvent ~ ~ nvvent ~', '~ nvvent ~ nvvent ~ nvvent ~ nvvent', '~'),
  Wake: bars('~', '~', '~ nvvent ~ nvvent', '~ nvvent ~ ~'),
  Motor: offbeat,
  Crank: bars(offbeat, offbeat, 'nvvent*4', '~'),
  Surge: offbeat,
  Arc: bars(offbeat, offbeat, offbeat, '~ nvvent ~ nvvent ~ ~ ~ ~'),
  Cut: bars('~ nvvent ~ ~ ~ nvvent ~ ~', '~ nvvent ~ nvvent ~ nvvent ~ ~'),
  Scatter: bars('~ nvvent ~ ~ ~ nvvent ~ nvvent', '~ nvvent ~ nvvent ~ ~ nvvent ~', '~ nvvent ~ nvvent ~ nvvent ~ nvvent', '~'),
  Lock: offbeat,
  Over: offbeat,
  Burn: bars(offbeat, offbeat, offbeat, '~'),
  Drain: bars(offbeat, '~ nvvent ~ nvvent', '~', '~'),
})).pan(.38).gain(0.34).orbit(BUS.metal).postgain(1)

foil: s(part({
  Latch: bars('~', '~', '~', '~ ~ ~ ~ nvfoil nvfoil nvfoil ~'),
  Circuit: 'nvfoil ~ ~ nvfoil nvfoil ~ ~ ~ nvfoil ~ ~ nvfoil nvfoil ~ ~ nvfoil',
  Step: 'nvfoil*16',
  Climb: bars('nvfoil*16', 'nvfoil*16', '[nvfoil nvfoil nvfoil]*8', '~'),
  Clamp: 'nvfoil*16',
  Bite: bars('nvfoil*16', 'nvfoil*16', 'nvfoil*16', 'nvfoil*12 ~@4'),
  Shred: bars('nvfoil nvfoil nvfoil ~ nvfoil nvfoil nvfoil [nvfoil nvfoil] nvfoil nvfoil ~ nvfoil nvfoil nvfoil [nvfoil nvfoil] ~', 'nvfoil nvfoil [nvfoil nvfoil nvfoil] ~ nvfoil ~ nvfoil nvfoil [nvfoil nvfoil] nvfoil ~ nvfoil nvfoil nvfoil ~ nvfoil'),
  Skid: bars('nvfoil*16', '[nvfoil nvfoil nvfoil]*8', 'nvfoil*16', '~'),
  Motor: 'nvfoil*8',
  Crank: bars('nvfoil*16', 'nvfoil*16', '[nvfoil nvfoil nvfoil]*8', '~'),
  Surge: 'nvfoil*16',
  Arc: bars('nvfoil*16', 'nvfoil*16', '[nvfoil nvfoil nvfoil]*8', 'nvfoil*6 ~@2'),
  Cut: bars('nvfoil*8', 'nvfoil nvfoil nvfoil [nvfoil nvfoil nvfoil] nvfoil nvfoil ~ nvfoil', '[nvfoil nvfoil nvfoil]*8', 'nvfoil ~ nvfoil ~ nvfoil ~ nvfoil ~'),
  Scatter: bars('nvfoil*16', '[nvfoil nvfoil nvfoil]*8', 'nvfoil*16', '~'),
  Lock: 'nvfoil*16',
  Over: 'nvfoil*16',
  Burn: bars('nvfoil*16', 'nvfoil*16', '[nvfoil nvfoil nvfoil]*8', '~'),
  Drain: bars('nvfoil*8', '~', '~', '~'),
})).velocity("[.89 .43 .74 .53 .96 .63 .54 .72]*2").pan(.69).gain(0.298).orbit(BUS.metal).postgain(1)

fault: s(part({
  Latch: bars('nvshear ~ ~ ~', '~ ~ ~ nvratchet', '~', '~ ~ nvratchet ~'),
  Circuit: bars('~', '~ ~ ~ nvratchet', '~', '~ ~ ~ [~ nvratchet]'),
  Step: bars('~', '~', '~', '~ ~ ~ [nvratchet nvratchet]'),
  Climb: bars('~', '~ ~ ~ nvratchet', 'nvrunaway', '~@7 [nvratchet ~]'),
  Clamp: bars('nvshear ~ ~ ~', '~', '~', '~ ~ ~ nvratchet'),
  Bite: bars('~', '~ ~ ~ nvratchet', '~', '~@8 nvratchet ~ nvratchet ~ ~@4'),
  Shred: bars('nvshear ~ ~ ~', '~ ~ ~ nvratchet', '~', '~ ~ ~ [nvratchet nvratchet]'),
  Skid: bars('~', '~ ~ nvratchet ~', '~ ~ ~ [nvratchet nvratchet nvratchet]', 'nvshear ~ ~ ~'),
  Vacuum: bars('nvcorona@2 ~@2', '~ ~ ~ nvratchet', 'nvcorona@2 ~@2', '~'),
  Wake: bars('nvcorona', '~ ~ ~ nvratchet', '~', 'nvrunaway'),
  Motor: bars('nvshear ~ ~ ~', '~', '~', '~ ~ ~ nvratchet'),
  Crank: bars('~', '~ ~ nvratchet nvratchet', 'nvrunaway', '~@7 [~ nvratchet]'),
  Surge: bars('nvshear ~ ~ ~', '~', '~', '~ ~ ~ nvratchet'),
  Arc: bars('~', '~', '~ ~ ~ [nvratchet nvratchet]', '~ ~ ~ nvratchet'),
  Cut: bars('~ nvratchet ~ ~', '~ ~ ~ nvratchet', '~ nvratchet ~ ~', 'nvratchet ~ nvratchet ~'),
  Scatter: bars('~', '~ ~ ~ nvratchet', '~ ~ ~ nvratchet', '~'),
  Lock: bars('nvshear ~ ~ ~', '~', '~', '~ ~ ~ nvratchet'),
  Over: bars('nvshear ~ ~ ~', '~', '~ ~ ~ nvratchet', '~ ~ ~ [nvratchet nvratchet]'),
  Burn: bars('~', '~ ~ ~ nvratchet', 'nvrunaway', '~'),
  Drain: bars('nvshear ~ ~ ~', '~', '~', '~ ~ ~ nvratchet'),
})).pan(.4).gain(0.6).orbit(BUS.dust).postgain(1)

field: s(part({
  Latch: bars('nvcorona ~', '~', '~', '~'),
  Climb: bars('nvcorona', '~', '~', '~'),
  Bite: bars('~', 'nvcorona', '~', '~'),
  Vacuum: bars('~', 'nvcorona', '~', 'nvcorona'),
  Wake: bars('~', 'nvcorona', 'nvcorona', '~'),
  Crank: bars('nvcorona', '~', '~', '~'),
  Surge: bars('nvcorona', '~', '~', '~'),
  Cut: bars('~', '~', '~', 'nvcorona ~'),
  Over: bars('nvcorona', '~', '~', '~'),
  Drain: bars('~', 'nvcorona', '~', '~'),
})).speed(.749).pan(.76).gain(0.44).orbit(BUS.dust).postgain(1)

rupture: s(part({
  Latch: bars('~', '~', '~', '~@6 nvrewind ~'),
  Climb: bars('~', '~', '~', '~@3 nvrewind@3 ~@2'),
  Bite: bars('~', '~', '~', '~@6 nvrewind@2'),
  Shred: bars('~', '~@6 nvrewind ~', '~', '~'),
  Skid: bars('~', '~', '~', '~@2 nvrewind@4 ~@2'),
  Vacuum: bars('~', '~', '~', 'nvrewind ~'),
  Crank: bars('~', '~', '~', '~ nvrewind@2 ~'),
  Cut: bars('nvrewind ~ ~ ~', '~', '~@3 nvrewind ~@4', '~@6 nvrewind@2'),
  Scatter: bars('~', '~ ~ ~ [nvrewind nvrewind]', '~', '~@3 nvrewind@3 ~@2'),
  Burn: bars('~', '~', '~', '~@6 nvrewind ~'),
})).pan("[.21 .75 .4 .8]").gain(.53).orbit(BUS.cut).postgain(1)

scene: s('ot_scene').n(arrange(...FORM.map((name, i) => [4, pure(i)])))

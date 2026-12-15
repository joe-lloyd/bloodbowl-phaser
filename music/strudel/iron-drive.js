setcpm(150 / 4)
samples('./audio/strudel.json')
const PACK = 'project://folder/overtime/'
const overtime = await fetch(PACK + 'overtime.mjs')
  .then((res) => res.text())
  .then((code) => import(URL.createObjectURL(new Blob([code], {type: 'text/javascript'}))))
  .then((pack) => pack.register(globalThis, PACK))

const BPM = 150
const PLAY_LAYER = 'song'
const FORM = ['I', 'I2', 'V', 'V2', 'C', 'C2', 'H', 'H2', 'B', 'B2', 'F', 'F2']
const LAYER_OF = {I: 'menu', V: 'drive', C: 'drive', H: 'final', B: 'final', F: 'final'}
const BUS = {keys: 121, oldKit: 122, oldGuitar: 123, sub: 124, pulse: 125, kit: 126, blast: 127, chug: 128, chip: 129, industrial: 130, electric: 131, didge: 132}

const letter = (name) => name.replace(/[0-9]+$/, '')
const lookup = (table, name) => {
  const value = table[name] ?? table[letter(name)]
  return typeof value === 'string' ? lookup(table, value) : value
}
const part = (sections) => arrange(...FORM.map((name) => [4, lookup(sections, name) ?? silence]))
const layerOf = (name) => (PLAY_LAYER === 'song' ? LAYER_OF[letter(name)] : PLAY_LAYER)
const steps = (hap) => hap.whole.end.sub(hap.whole.begin).valueOf() * 16
const hold = (length) => (hap) => hap.withValue((value) => ({...value, clip: length / steps(hap)}))
const place = (hap) => hap.withValue((value) => ({...value, pos: hap.whole.begin.valueOf()}))
const sweep = (hap) => hap.withValue((value) => ({...value, sweep: .5 + .5 * Math.cos(Math.PI * hap.whole.begin.valueOf() / 2 + .55)}))
const RIDES = {
  chip: [[0, 1], [11.94, 1], [11.97408, .9736], [12.02998, .8136], [12.05998, .795], [15.94, .795], [15.97, .8136], [16.0259, .9736], [16.05998, 1], [19.14, 1], [19.17, .9814], [19.2259, .8214], [19.25998, .795], [22.34, .795], [22.37, .8136], [22.4259, .9736], [22.45998, 1], [31.94, 1], [31.97408, .9736], [32.02998, .8136], [32.05998, .795], [35.14, .795], [35.17, .8136], [35.2259, .9736], [35.25998, 1], [37.54, 1], [37.57408, .9736], [37.62998, .8136], [37.65998, .795], [38.34, .795], [38.35893, .7881], [38.37408, .759], [38.41583, .5852], [38.42998, .5405], [38.45998, .515], [39.94, .515], [40.05998, .54], [44.74, .54], [44.75683, .548], [44.77, .5818], [44.78415, .6553], [44.81277, .8644], [44.8259, .9408], [44.84104, .9887], [44.85998, 1], [47.94, 1], [47.97, .9814], [48.0259, .8214], [48.05998, .795], [51.14, .795], [51.17, .8136], [51.2259, .9736], [51.25998, 1], [54.34, 1], [54.37, .9814], [54.4259, .8214], [54.45998, .795], [57.54, .795], [57.57408, .8214], [57.62998, .9814], [57.65998, 1], [62.34, 1], [62.37, .9814], [62.4259, .8214], [62.45998, .795], [63.94, .795], [63.97, .8136], [64.0259, .9736], [64.05998, 1], [71.94, 1], [71.97408, .9736], [72.02998, .8136], [72.05998, .795], [73.54, .795], [73.55893, .7881], [73.57408, .759], [73.61583, .5852], [73.62998, .5405], [73.65998, .515], [74.34, .515], [74.45998, .54], [75.14, .54], [75.15893, .5513], [75.17408, .5991], [75.18721, .6756], [75.21583, .8847], [75.22998, .9582], [75.24315, .992], [75.25998, 1], [76.79998, 1]],
  industrialWindows: [[0, 0], [11.99998, 0], [12, 1], [15.99998, 1], [16, 0], [19.19998, 0], [19.2, 1], [22.39998, 1], [22.4, 0], [31.99998, 0], [32, 1], [35.19998, 1], [35.2, 0], [37.59998, 0], [37.6, 1], [39.99998, 1], [40, 0], [47.99998, 0], [48, 1], [51.19998, 1], [51.2, 0], [54.39998, 0], [54.4, 1], [57.59998, 1], [57.6, 0], [62.39998, 0], [62.4, 1], [63.99998, 1], [64, 0], [71.99998, 0], [72, 1], [74.39998, 1], [74.4, 0], [76.79998, 0]],
  industrial: [[0, 0], [12, 0], [12.00011, .1762], [12.00025, .8237], [12.00039, 1.851], [12.00068, 4.589], [12.00082, 5.666], [12.00095, 6.386], [12.00109, 6.638], [15.981, 6.638], [15.98304, 6.451], [15.98517, 5.878], [15.98762, 4.837], [15.99281, 2.074], [15.9951, 1.023], [15.99762, .2497], [15.99998, 2.489e-32], [19.2, 0], [19.20011, .1728], [19.20025, .808], [19.20039, 1.816], [19.20068, 4.502], [19.20082, 5.559], [19.20095, 6.264], [19.20109, 6.512], [22.381, 6.512], [22.38304, 6.328], [22.38517, 5.766], [22.38762, 4.745], [22.39281, 2.034], [22.3951, 1.004], [22.39762, .2449], [22.39998, 2.442e-32], [32, 0], [32.00011, .1732], [32.00025, .81], [32.00039, 1.82], [32.00068, 4.513], [32.00082, 5.572], [32.00095, 6.28], [32.00109, 6.528], [35.181, 6.528], [35.18304, 6.344], [35.18517, 5.78], [35.18762, 4.756], [35.19281, 2.039], [35.1951, 1.006], [35.19762, .2455], [35.19998, 2.448e-32], [37.6, 0], [37.60011, .184], [37.60025, .8603], [37.60039, 1.933], [37.60068, 4.794], [37.60082, 5.918], [37.60095, 6.67], [37.60109, 6.934], [38.34, 6.934], [38.35893, 6.859], [38.37408, 6.542], [38.38721, 6.036], [38.41583, 4.652], [38.42998, 4.165], [38.44315, 3.942], [38.45998, 3.889], [39.981, 3.889], [39.98304, 3.779], [39.98517, 3.443], [39.98762, 2.833], [39.9951, .5995], [39.99762, .1463], [39.99998, 1.458e-32], [48, 0], [48.00011, .1857], [48.00025, .8685], [48.00039, 1.952], [48.00068, 4.839], [48.00082, 5.974], [48.00095, 6.733], [48.00109, 7], [51.181, 7], [51.18304, 6.802], [51.18517, 6.197], [51.18762, 5.1], [51.19281, 2.186], [51.1951, 1.079], [51.19762, .2633], [51.19998, 2.624e-32], [54.4, 0], [54.40011, .17], [54.40025, .7951], [54.40039, 1.787], [54.40068, 4.43], [54.40082, 5.47], [54.40095, 6.164], [54.40109, 6.408], [57.581, 6.408], [57.58336, 6.167], [57.58587, 5.42], [57.58816, 4.406], [57.59336, 1.739], [57.5958, .7342], [57.59794, .1811], [57.59998, 2.403e-32], [62.4, 0], [62.40011, .1878], [62.40025, .8782], [62.40039, 1.974], [62.40068, 4.893], [62.40082, 6.041], [62.40095, 6.809], [62.40109, 7.078], [63.981, 7.078], [63.98304, 6.878], [63.98517, 6.267], [63.98762, 5.157], [63.99281, 2.211], [63.9951, 1.091], [63.99762, .2662], [63.99998, 2.654e-32], [72, 0], [72.00011, .1897], [72.00025, .887], [72.00039, 1.993], [72.00068, 4.942], [72.00082, 6.102], [72.00095, 6.877], [72.00109, 7.149], [73.54, 7.149], [73.55893, 7.071], [73.57408, 6.745], [73.58721, 6.223], [73.61583, 4.796], [73.62998, 4.295], [73.64315, 4.064], [73.65998, 4.009], [74.381, 4.009], [74.38336, 3.858], [74.38587, 3.391], [74.39336, 1.088], [74.3958, .4593], [74.39794, .1133], [74.39998, 1.503e-32], [76.79998, 0]],
  electricWindows: [[0, 0], [38.39998, 0], [38.4, 1], [44.79998, 1], [44.8, 0], [73.59998, 0], [73.6, 1], [75.19998, 1], [75.2, 0], [76.79998, 0]],
  electric: [[0, 0], [38.4, 0], [38.40011, .2605], [38.40025, 1.218], [38.40039, 2.737], [38.40068, 6.787], [38.40082, 8.379], [38.40095, 9.443], [38.40109, 9.816], [39.94, 9.816], [40.05998, 9.358], [44.781, 9.358], [44.78304, 9.094], [44.78517, 8.286], [44.78762, 6.818], [44.79281, 2.923], [44.7951, 1.443], [44.79762, .352], [44.79998, 3.509e-32], [73.6, 0], [73.60014, .4127], [73.60027, 1.588], [73.60041, 3.347], [73.6007, 7.82], [73.60084, 9.499], [73.60098, 10.56], [73.60109, 10.84], [74.34, 10.84], [74.45998, 10.34], [75.181, 10.34], [75.18304, 10.05], [75.18517, 9.154], [75.18762, 7.532], [75.19281, 3.229], [75.1951, 1.594], [75.19762, .3888], [75.19998, 3.876e-32], [76.79998, 0]],
}
const SCENES = {menu: [.68, 0, 0], drive: [.7221, .6264, 0], final: [.6612, .7134, .8004]}
await overtime.stage({
  bpm: BPM,
  nodes: [
    {name: 'keys', inputs: [[BUS.keys, 1]], effects: [{room: 'iron-keys', wet: 0.32}, {echo: [[0.3, 0.185, 'swap']]}, {drive: .6233, out: 0.86}]},
    {name: 'old', inputs: [[BUS.oldKit, 3.469], [BUS.oldGuitar, 6.983]], effects: [{room: 'iron-old', wet: 0.109}, {drive: .1292, out: 0.88}]},
    {name: 'chip', inputs: [[BUS.chip, 1]], effects: [{echo: [[0.3, 0.206, 'swap']]}, {gain: 8.966}, {ride: RIDES.chip}]},
    {name: 'industrial', inputs: [[BUS.industrial, 1]], effects: [{ride: RIDES.industrialWindows}, {echo: [[.2, .154, 'swap'], [.4, .078, 'same'], [.011, .16, 'LL'], [.016, .16, 'RR']], band: [510, 3650]}, {channels: [1.109, .8775]}, {ride: RIDES.industrial}]},
    {name: 'electric', inputs: [[BUS.electric, 1]], effects: [{ride: RIDES.electricWindows}, {echo: [[.3, .214, 'swap'], [.6, .086, 'same'], [.015, .115, 'RL'], [.022, .122, 'LR']], band: [420, 3900]}, {room: 'iron-electric', wet: 0.074}, {channels: [.8832, 1.105]}, {ride: RIDES.electric}]},
    {name: 'lead', inputs: [['chip', 1], ['industrial', 1], ['electric', 1]]},
    {name: 'didge', inputs: [[BUS.didge, 1]], effects: [{room: 'iron-keys', wet: 0.26}]},
    {name: 'menu', layer: 0, inputs: [[BUS.sub, 2.42], [BUS.pulse, 3.099], ['keys', 5.151], ['old', 3.447], [BUS.chug, 9.15], ['lead', .265], ['didge', 1.4]], effects: [{room: 'iron-lanterns', wet: 0.109}, {drive: .1384, out: 0.88}]},
    {name: 'drive', layer: 1, inputs: [[BUS.kit, 3.472], ['old', 3.94], [BUS.chug, 3.477], ['lead', .49], ['didge', 1.2]], effects: [{room: 'iron-rush', wet: 0.109}, {drive: .1171, out: 0.88}]},
    {name: 'final', layer: 2, inputs: [[BUS.blast, 6.796], [BUS.sub, .9452], ['lead', .87], ['didge', 1]], effects: [{room: 'iron-overtime', wet: 0.109}, {drive: .1118, out: 0.88}]},
  ],
  sections: FORM.map((name) => SCENES[layerOf(name)]),
})
all((x) => overtime.warm(x, {cps: BPM / 240, cycles: FORM.length * 4}))

pad: note(part({
  I: "<[[c#4,f#4]] [[b3,e4]] [[c#4,g#4]] [[b3,e4]]>",
  I2: "<[[c#4,f#4]] [[b3,e4]] [[c#4,g#4]] [[b3,f#4]]>",
  V: "<[[c#4,g#4]] [[b3,e4]] [[c#4,f#4]] [[b3,e4]]>",
  V2: "<[[a3,d4]] [[c#4,g#4]] [[b3,e4]] [[c4,f4]]>",
  C: "<[[c#4,f#4]] [[b3,e4]]!2 [[c#4,g#4]]>",
  C2: "<[[b3,e4]] [[c#4,f#4]] [[a3,d4]] [[c4,f4]]>",
  H: 'I',
  H2: "<[[c#4,f#4]] [[b3,e4]] [[c#4,b4]] [[b3,f#4]]>",
  B: "<[[a3,d4]] [[c#4,g#4]] [[b3,e4]] [[c#4,g#4]]>",
  B2: "<[[c#4,f#4]] [[b3,e4]] [[c#4,g#4]] [[c4,f4]]>",
  F: 'C',
  F2: "<[[a3,d4]] [[b3,f#4]] [[c#4,g#4]] [[c4,f4]]>",
})).s('iron_pad').withHap(hold(21)).layer((x) => x.gain(.09758).pan(.2576), (x) => x.tune(.097).withHap(hold(21.3)).gain(.07071).pan(.8174)).orbit(BUS.keys).postgain(1)

padAlt: note(part({
  I: "<[[a3,e4]] [[g#3,d4]] [[a3,e4]] [[g#3,c#4]]>",
  I2: "<[[a3,e4]] [[g#3,d4]] [[a3,e4]] [[g#3,e4]]>",
  V: "<[[a3,e4]] [[g#3,c#4]] [[a3,e4]] [[g#3,d4]]>",
  V2: "<[[f#3,c#4]] [[a3,e4]] [[g#3,c#4]]!2>",
  C: "<[[a3,e4]] [[g#3,d4]] [[g#3,c#4]] [[a3,e4]]>",
  C2: "<[[g#3,c#4]] [[a3,e4]] [[f#3,c#4]] [[g#3,c#4]]>",
  H: 'I',
  H2: 'I2',
  B: "<[[f#3,c#4]] [[a3,e4]] [[g#3,c#4]] [[a3,e4]]>",
  B2: 'I',
  F: 'C',
  F2: "<[[f#3,c#4]] [[g#3,e4]] [[a3,e4]] [[g#3,c#4]]>",
})).s('iron_pad').withHap(hold(21)).layer((x) => x.gain(.09758).pan(.7424), (x) => x.tune(.097).withHap(hold(21.3)).gain(.07071).pan(.1826)).orbit(BUS.keys).postgain(1)

keys: note(part({
  I: "<d2 e2 f#2 c#2>",
  I2: "<d2 e2 f#2 e2>",
  V: "<f#2 c#2 d2 e2>",
  V2: "<b1 f#2 c#2!2>",
  C: "<d2 e2 c#2 f#2>",
  C2: "<c#2 d2 b1 c#2>",
  H: 'I',
  H2: "<d2 e2 a1 e2>",
  B: "<b1 f#2 c#2 f#2>",
  B2: 'I',
  F: 'C',
  F2: "<b1 e2 f#2 c#2>",
})).s('iron_keys').withHap(hold(22.5)).gain(.285).orbit(BUS.keys).postgain(1)

keysOctave: note(part({
  I: "<d3 e3 f#3 c#3>",
  I2: "<d3 e3 f#3 e3>",
  V: "<f#3 c#3 d3 e3>",
  V2: "<b2 f#3 c#3!2>",
  C: "<d3 e3 c#3 f#3>",
  C2: "<c#3 d3 b2 c#3>",
  H: 'I',
  H2: "<d3 e3 a2 e3>",
  B: "<b2 f#3 c#3 f#3>",
  B2: 'I',
  F: 'C',
  F2: "<b2 e3 f#3 c#3>",
})).s('iron_keys').withHap(hold(18)).nudge(.0068).gain(.198).pan(.5415).orbit(BUS.keys).postgain(1)

arpLeft: note(part({
  I: "<[~ ~ ~ c#4 f#4@3 c#4] [b3@11 e4@3 b3@2] [~ c#4@3 g#4@4] [~ ~ ~ b3 e4@3 b3]>",
  I2: "<[c#4@11 f#4@3 c#4@2] [~ b3@3 e4@4] [~ ~ ~ c#4 g#4@3 c#4] [b3@11 f#4@3 b3@2]>",
  V: "<[~ c#4@3 g#4@4] [~ ~ ~ b3 e4@3 b3] [c#4@11 f#4@3 c#4@2] [~ b3@3 e4@4]>",
  V2: "<[~ ~ ~ a3 d4@3 a3] [c#4@11 g#4@3 c#4@2] [~ b3@3 e4@4] [~ ~ ~ c4 f4@3 c4]>",
  C: "<[c#4@11 f#4@3 c#4@2] [~ b3@3 e4@4] [~ ~ ~ b3 e4@3 b3] [c#4@11 g#4@3 c#4@2]>",
  C2: "<[~ b3@3 e4@4] [~ ~ ~ c#4 f#4@3 c#4] [a3@11 d4@3 a3@2] [~ c4@3 f4@4]>",
  H: 'I',
  H2: "<[c#4@11 f#4@3 c#4@2] [~ b3@3 e4@4] [~ ~ ~ c#4 b4@3 c#4] [b3@11 f#4@3 b3@2]>",
  B: "<[~ a3@3 d5@4] [~ ~ ~ c#4 g#5@3 c#5] [b3@11 e5@3 b4@2] [~ c#4@3 g#5@4]>",
  B2: "<[~ ~ ~ c#4 f#5@3 c#5] [b3@11 e5@3 b4@2] [~ c#4@3 g#5@4] [~ ~ ~ c4 f5@3 c5]>",
  F: 'C',
  F2: "<[~ a3@3 d4@4] [~ ~ ~ b3 f#4@3 b3] [c#4@11 g#4@3 c#4@2] [~ c4@3 f4@4]>",
})).s('iron_keys').withHap(hold(14.5)).gain(rand.range(.1061, .1895)).pan(.3585).orbit(BUS.keys).postgain(1)

arpRight: note(part({
  I: "<[a3@2 e4@9 e4@5] [~ d4@2 g#3 d4@4] [a3@6 e4@5 e4@3 a3@2] [g#3@2 c#4@9 c#4@5]>",
  I2: "<[~ e4@2 a3 e4@4] [g#3@6 d4@5 d4@3 g#3@2] [a3@2 e4@9 e4@5] [~ e4@2 g#3 e4@4]>",
  V: "<[a3@6 e4@5 e4@3 a3@2] [g#3@2 c#4@9 c#4@5] [~ e4@2 a3 e4@4] [g#3@6 d4@5 d4@3 g#3@2]>",
  V2: "<[f#3@2 c#4@9 c#4@5] [~ e4@2 a3 e4@4] [g#3@6 c#4@5 c#4@3 g#3@2] [g#3@2 c#4@9 c#4@5]>",
  C: "<[~ e4@2 a3 e4@4] [g#3@6 d4@5 d4@3 g#3@2] [g#3@2 c#4@9 c#4@5] [~ e4@2 a3 e4@4]>",
  C2: "<[g#3@6 c#4@5 c#4@3 g#3@2] [a3@2 e4@9 e4@5] [~ c#4@2 f#3 c#4@4] [g#3@6 c#4@5 c#4@3 g#3@2]>",
  H: 'I',
  H2: 'I2',
  B: "<[f#3@6 c#4@5 c#5@3 f#4@2] [a3@2 e4@9 e5@5] [~ c#4@2 g#3 c#5@4] [a3@6 e4@5 e5@3 a4@2]>",
  B2: "<[a3@2 e4@9 e5@5] [~ d4@2 g#3 d5@4] [a3@6 e4@5 e5@3 a4@2] [g#3@2 c#4@9 c#5@5]>",
  F: 'C',
  F2: "<[f#3@6 c#4@5 c#4@3 f#3@2] [g#3@2 e4@9 e4@5] [~ e4@2 a3 e4@4] [g#3@6 c#4@5 c#4@3 g#3@2]>",
})).s('iron_keys').withHap(hold(14.5)).gain(rand.range(.1061, .1895)).pan(.6415).orbit(BUS.keys).postgain(1)

hook: note(part({
  I: "<[e5@2 c#5 e5@2 f#5 a5@2] [g#5@3 e5 b4@2 c#5@2] [c#5@2 a4 c#5@2 e5 c#5@2] [g#4 b4 c#5@2]>",
  I2: "<[e5@2 c#5 e5@2 f#5 a5@2] [b5@2 g#5 e5@2 f#5@3] [a5 g#5 f#5@2] [~ ~ e5 b4 c#5@4]>",
  H: 'I',
  H2: 'I2',
  F: 'I',
  F2: "<[e5@2 c#5 e5@2 f#5 a5@2] [b5@2 g#5 e5@2 f#5@3] [a5 g#5 f#5@2] [~ e5 c#5@2]>",
})).s('iron_keys').withHap(hold(13.8)).gain(.297).pan(.5255).orbit(BUS.keys).postgain(1)

fill: note(part({
  V: "<[a4@3 c#5@2 e5@3] [g#4@3 b4@2 c#5@3] [a4@3 c#5@2 e5@3] [g#4@3 b4@2 d5@3]>",
  V2: "<[f#4@3 a4@2 c#5@3] [a4@3 c#5@2 e5@3] [g#4@3 b4@2 c#5@3] [g#4@3 c5@2 c#5@3]>",
  C: "<[a4@3 c#5@2 e5@3] [g#4@3 b4@2 d5@3] [g#4@3 b4@2 c#5@3] [a4@3 c#5@2 e5@3]>",
  C2: "<[g#4@3 b4@2 c#5@3] [a4@3 c#5@2 e5@3] [f#4@3 a4@2 c#5@3] [g#4@3 c5@2 c#5@3]>",
  B: "<[f#4@3 a4@2 c#5@3] [a4@3 c#5@2 e5@3] [g#4@3 b4@2 c#5@3] [a4@3 c#5@2 e5@3]>",
  B2: "<[a4@3 c#5@2 e5@3] [g#4@3 b4@2 d5@3] [a4@3 c#5@2 e5@3] [g#4@3 c5@2 c#5@3]>",
})).s('iron_keys').withHap(hold(11.5)).gain(.1909).pan(.4327).orbit(BUS.keys).postgain(1)

guitarMute: note(part({
  I: `<
    [~@3 d2 d2@2 d2@2 ~@3 d2 d2@2 d2@2]
    [~@6 e2@2 e2 e2@2 ~@3 e2@2]
    [f#2@2 f#2 ~@3 f#2@2 ~@3 f#2@2 f#2 f#2@2]
    [~@5 c#2 c#2@2 c#2@2 c#2@2 d2@2 c#2@2]
  >`,
  I2: `<
    [~@3 d2 d2@2 d2@2 ~@3 d2 d2@2 d2@2]
    [~@6 e2@2 e2 e2@2 ~@3 e2@2]
    [f#2@2 f#2 ~@3 f#2@2 ~@3 f#2@2 f#2 f#2@2]
    [~@5 e2 e2@2 e2@2 e2@2 f2@2 e2@2]
  >`,
  V: `<
    [f#2 f#2 f#2@2 f#2@2 f#2@2 f#2 f#2 f#2@2 f#2@2 ~@2]
    [c#2@2 c#2@2 ~@2 c#2@2 c#2 c#2@2 c#2@2 c#2@2 ~]
    [d2 d2 d2@2 d2@2 d2@2 d2 d2 d2@2 d2@2 d2@2]
    [~@3 e2@2 ~ e2@2 ~@3 e2@2 ~@3]
  >`,
  V2: `<
    [b1 b1 b1@2 b1@2 b1@2 b1 b1 b1@2 b1@2 ~@2]
    [f#2@2 f#2@2 ~@2 f#2@2 f#2 f#2@2 f#2@2 f#2@2 ~]
    [c#2 c#2 c#2@2 c#2@2 c#2@2 c#2 c#2 c#2@2 c#2@2 c#2@2]
    [~@3 c#2@2 ~ c#2@2 ~@3 c#2@2 ~@3]
  >`,
  C: `<
    [d2@2 d2@2 d2@2 d2 d2 d2@2 d2@2 d2@2 d2 d2]
    [e2@2 e2 e2 e2@2 e2@2 e2@2 e2 e2 e2@2 e2@2]
    [c#2@2 c#2@2 c#2@2 c#2 c#2 c#2@2 c#2@2 c#2@2 c#2 c#2]
    [f#2 f#2 f#2@2 f#2 f#2 f#2@2 f#2@2 f#2@2 g2@2 f#2@2]
  >`,
  C2: `<
    [c#2@2 c#2@2 c#2@2 c#2 c#2 c#2@2 c#2@2 c#2@2 c#2 c#2]
    [d2@2 d2 d2 d2@2 d2@2 d2@2 d2 d2 d2@2 d2@2]
    [b1@2 b1@2 b1@2 b1 b1 b1@2 b1@2 b1@2 b1 b1]
    [c#2 c#2 c#2@2 c#2 c#2 c#2@2 c#2@2 c#2@2 d2@2 c#2@2]
  >`,
  H: "<[~ ~ d2 d2 ~ ~ ~ d2] [~ ~ ~ e2 ~ ~ e2 e2] [f#2 f#2 f#2 ~ ~ f#2 f#2 f#2] [~ ~ ~ c#2 ~ ~ ~ ~]>",
  H2: "<[~ ~ d2 d2 ~ ~ ~ d2] [~ ~ ~ e2 ~ ~ e2 e2] [a1 a1 a1 ~ ~ a1 a1 a1] [~ ~ ~ e2 ~ ~ ~ ~]>",
  B: `<
    [~@6 b1@2 ~@5 b1@2 ~]
    [~@3 f#2@2 ~ f#2@2 ~@2 f#2@2 ~ f#2 f#2@2]
    [~@6 c#2@2 ~@5 c#2@2 ~]
    [~@3 f#2@2 ~ f#2@2 ~@4 g2@2 ~@2]
  >`,
  B2: `<
    [~@6 d2@2 ~@5 d2@2 ~]
    [~@3 e2@2 ~ e2@2 ~@2 e2@2 ~ e2 e2@2]
    [~@6 f#2@2 ~@5 f#2@2 ~]
    [~@3 c#2@2 ~ c#2@2 ~@4 d2@2 ~@2]
  >`,
  F: `<
    [d2@2 d2 d2 d2@2 d2@2 d2@2 d2 d2 d2@2 d2@2]
    [e2@2 e2@2 e2@2 e2 e2 e2@2 e2 e2 e2@2 e2@2]
    [c#2 c#2 c#2@2 c#2@2 c#2@2 c#2 c#2 c#2@2 c#2@2 c#2@2]
    [f#2@2 f#2@2 f#2@2 f#2@2 ~@3 f#2@2 f#2 f#2@2]
  >`,
  F2: `<
    [b1@2 b1 b1 b1@2 b1@2 b1@2 b1 b1 b1@2 b1@2]
    [e2@2 e2@2 e2@2 e2 e2 e2@2 e2 e2 e2@2 e2@2]
    [f#2 f#2 f#2@2 f#2@2 f#2@2 f#2 f#2 f#2@2 f#2@2 f#2@2]
    [c#2@2 c#2@2 c#2@2 c#2@2 ~@3 c#2@2 c#2 c#2@2]
  >`,
})).s('iron_strings_mute').gain(.2192).layer((x) => x.side(-1).pan(.1575), (x) => x.side(1).pan(.8425).nudge(.006)).orbit(BUS.oldGuitar).postgain(1)

guitarRing: note(part({
  I: "<[d2@3 ~@5 d2@3 ~@5] [e2@3 e2@3 ~@5 e2@3 ~@2] [~@3 f#2@3 ~@2 f#2@3 ~@5] [c#2@5 ~@11]>",
  I2: "<[d2@3 ~@5 d2@3 ~@5] [e2@3 e2@3 ~@5 e2@3 ~@2] [~@3 f#2@3 ~@2 f#2@3 ~@5] [e2@5 ~@11]>",
  V: "<~!3 [e2@3 ~@5 e2@3 ~@5]>",
  V2: "<~!3 [c#2@3 ~@5 c#2@3 ~@5]>",
  H: `<
    [d2@4 ~@4 d2@3 d2@3 ~@2]
    [e2@3 e2@3 ~@2 e2@4 ~@4]
    [~ ~ ~ f#2@2 ~ ~ ~]
    [c#2@3 c#2@3 ~@2 c#2@3 c#2@5]
  >`,
  H2: "<[d2@4 ~@4 d2@3 d2@3 ~@2] [e2@3 e2@3 ~@2 e2@4 ~@4] [~ ~ ~ a1@2 ~ ~ ~] [e2@3 e2@3 ~@2 e2@3 e2@5]>",
  B: "<[b1@6 ~@2 b1@5 ~@3] [f#2@3 ~@13] [c#2@6 ~@2 c#2@5 ~@3] [f#2@3 ~@5 f#2@4 ~@4]>",
  B2: "<[d2@6 ~@2 d2@5 ~@3] [e2@3 ~@13] [f#2@6 ~@2 f#2@5 ~@3] [c#2@3 ~@5 c#2@4 ~@4]>",
  F: "<~!3 [~@8 f#2@3 ~@5]>",
  F2: "<~!3 [~@8 c#2@3 ~@5]>",
})).s('iron_strings').gain(.1909).layer((x) => x.side(-1).pan(.1575), (x) => x.side(1).pan(.8425).nudge(.006)).orbit(BUS.oldGuitar).postgain(1)

riff: note(part({
  I: `<
    [d1@3 d1 d1@2 d1@2 d1@3 d1 d1@2 d1@2]
    [e1@3 e1@3 e1@2 e1 e1@2 e1@3 e1@2]
    [f#1@2 f#1 f#1@3 f#1@2 f#1@3 f#1@2 f#1 f#1@2]
    [c#1@5 c#1 c#1@2 c#1@2 c#1@2 d1@2 c#1@2]
  >`,
  I2: `<
    [d1@3 d1 d1@2 d1@2 d1@3 d1 d1@2 d1@2]
    [e1@3 e1@3 e1@2 e1 e1@2 e1@3 e1@2]
    [f#1@2 f#1 f#1@3 f#1@2 f#1@3 f#1@2 f#1 f#1@2]
    [e1@5 e1 e1@2 e1@2 e1@2 f1@2 e1@2]
  >`,
  V: `<
    [f#1 f#1 f#1@2 f#1@2 f#1@2 f#1 f#1 f#1@2 f#1@2 ~@2]
    [c#1@2 c#1@2 ~@2 c#1@2 c#1 c#1@2 c#1@2 c#1@2 ~]
    [d1 d1 d1@2 d1@2 d1@2 d1 d1 d1@2 d1@2 d1@2]
    [e1@3 e1@2 ~ e1@2 e1@3 e1@2 ~@3]
  >`,
  V2: `<
    [b1 b1 b1@2 b1@2 b1@2 b1 b1 b1@2 b1@2 ~@2]
    [f#1@2 f#1@2 ~@2 f#1@2 f#1 f#1@2 f#1@2 f#1@2 ~]
    [c#1 c#1 c#1@2 c#1@2 c#1@2 c#1 c#1 c#1@2 c#1@2 c#1@2]
    [c#1@3 c#1@2 ~ c#1@2 c#1@3 c#1@2 ~@3]
  >`,
  C: `<
    [d1@2 d1@2 d1@2 d1 d1 d1@2 d1@2 d1@2 d1 d1]
    [e1@2 e1 e1 e1@2 e1@2 e1@2 e1 e1 e1@2 e1@2]
    [c#1@2 c#1@2 c#1@2 c#1 c#1 c#1@2 c#1@2 c#1@2 c#1 c#1]
    [f#1 f#1 f#1@2 f#1 f#1 f#1@2 f#1@2 f#1@2 g1@2 f#1@2]
  >`,
  C2: `<
    [c#1@2 c#1@2 c#1@2 c#1 c#1 c#1@2 c#1@2 c#1@2 c#1 c#1]
    [d1@2 d1 d1 d1@2 d1@2 d1@2 d1 d1 d1@2 d1@2]
    [b1@2 b1@2 b1@2 b1 b1 b1@2 b1@2 b1@2 b1 b1]
    [c#1 c#1 c#1@2 c#1 c#1 c#1@2 c#1@2 c#1@2 d1@2 c#1@2]
  >`,
  H: `<
    [d1@4 d1@2 d1@2 d1@3 d1@3 d1@2]
    [e1@3 e1@3 e1@2 e1@4 e1@2 e1@2]
    [f#1 f#1 f#1 f#1@2 f#1 f#1 f#1]
    [c#1@3 c#1@3 c#1@2 c#1@3 c#1@5]
  >`,
  H2: `<
    [d1@4 d1@2 d1@2 d1@3 d1@3 d1@2]
    [e1@3 e1@3 e1@2 e1@4 e1@2 e1@2]
    [a1 a1 a1 a1@2 a1 a1 a1]
    [e1@3 e1@3 e1@2 e1@3 e1@5]
  >`,
  B: `<
    [b1@6 b1@2 b1@5 b1@2 ~]
    [f#1@3 f#1@2 ~ f#1@2 ~@2 f#1@2 ~ f#1 f#1@2]
    [c#1@6 c#1@2 c#1@5 c#1@2 ~]
    [f#1@3 f#1@2 ~ f#1@2 f#1@4 g1@2 ~@2]
  >`,
  B2: `<
    [d1@6 d1@2 d1@5 d1@2 ~]
    [e1@3 e1@2 ~ e1@2 ~@2 e1@2 ~ e1 e1@2]
    [f#1@6 f#1@2 f#1@5 f#1@2 ~]
    [c#1@3 c#1@2 ~ c#1@2 c#1@4 d1@2 ~@2]
  >`,
  F: `<
    [d1@2 d1 d1 d1@2 d1@2 d1@2 d1 d1 d1@2 d1@2]
    [e1@2 e1@2 e1@2 e1 e1 e1@2 e1 e1 e1@2 e1@2]
    [c#1 c#1 c#1@2 c#1@2 c#1@2 c#1 c#1 c#1@2 c#1@2 c#1@2]
    [f#1@2 f#1@2 f#1@2 f#1@2 f#1@3 f#1@2 f#1 f#1@2]
  >`,
  F2: `<
    [b1@2 b1 b1 b1@2 b1@2 b1@2 b1 b1 b1@2 b1@2]
    [e1@2 e1@2 e1@2 e1 e1 e1@2 e1 e1 e1@2 e1@2]
    [f#1 f#1 f#1@2 f#1@2 f#1@2 f#1 f#1 f#1@2 f#1@2 f#1@2]
    [c#1@2 c#1@2 c#1@2 c#1@2 c#1@3 c#1@2 c#1 c#1@2]
  >`,
})).s('iron_chug').withHap(place).gain(1).orbit(BUS.chug).postgain(1)

sub: note(part({
  I: `<
    [d1@3 ~ d1@2 d1@2 d1@3 ~ d1@2 d1@2]
    [e1@3 e1@3 e1@2 e1 e1@2 e1@3 e1@2]
    [f#1@2 f#1 f#1@3 f#1@2 f#1@3 f#1@2 ~ f#1@2]
    [c#1@5 ~ c#1@2 c#1@2 c#1@2 d1@2 c#1@2]
  >`,
  I2: `<
    [d1@3 ~ d1@2 d1@2 d1@3 ~ d1@2 d1@2]
    [e1@3 e1@3 e1@2 e1 e1@2 e1@3 e1@2]
    [f#1@2 f#1 f#1@3 f#1@2 f#1@3 f#1@2 ~ f#1@2]
    [e1@5 ~ e1@2 e1@2 e1@2 f1@2 e1@2]
  >`,
  V: `<
    [f#1 ~ f#1@2 f#1@2 f#1@2 f#1 ~ f#1@2 f#1@2 ~@2]
    [c#1@2 c#1@2 ~@2 c#1@2 c#1 c#1@2 c#1@2 c#1@2 ~]
    [d1 ~ d1@2 d1@2 d1@2 d1 ~ d1@2 d1@2 d1@2]
    [e1@3 e1@2 ~ e1@2 e1@3 e1@2 ~@3]
  >`,
  V2: `<
    [b1 ~ b1@2 b1@2 b1@2 b1 ~ b1@2 b1@2 ~@2]
    [f#1@2 f#1@2 ~@2 f#1@2 f#1 f#1@2 f#1@2 f#1@2 ~]
    [c#1 ~ c#1@2 c#1@2 c#1@2 c#1 ~ c#1@2 c#1@2 c#1@2]
    [c#1@3 c#1@2 ~ c#1@2 c#1@3 c#1@2 ~@3]
  >`,
  C: `<
    [d1@2 d1@2 d1@2 d1 ~ d1@2 d1@2 d1@2 d1 ~]
    [e1@2 e1 ~ e1@2 e1@2 e1@2 e1 ~ e1@2 e1@2]
    [c#1@2 c#1@2 c#1@2 c#1 ~ c#1@2 c#1@2 c#1@2 c#1 ~]
    [f#1 ~ f#1@2 f#1 ~ f#1@2 f#1@2 f#1@2 g1@2 f#1@2]
  >`,
  C2: `<
    [c#1@2 c#1@2 c#1@2 c#1 ~ c#1@2 c#1@2 c#1@2 c#1 ~]
    [d1@2 d1 ~ d1@2 d1@2 d1@2 d1 ~ d1@2 d1@2]
    [b1@2 b1@2 b1@2 b1 ~ b1@2 b1@2 b1@2 b1 ~]
    [c#1 ~ c#1@2 c#1 ~ c#1@2 c#1@2 c#1@2 d1@2 c#1@2]
  >`,
  H: `<
    [d1@4 d1@2 d1@2 d1@3 d1@3 d1@2]
    [e1@3 e1@3 e1@2 e1@4 e1@2 e1@2]
    [f#1 f#1 f#1 f#1@2 f#1 f#1 f#1]
    [c#1@3 c#1@3 c#1@2 c#1@3 c#1@5]
  >`,
  H2: `<
    [d1@4 d1@2 d1@2 d1@3 d1@3 d1@2]
    [e1@3 e1@3 e1@2 e1@4 e1@2 e1@2]
    [a1 a1 a1 a1@2 a1 a1 a1]
    [e1@3 e1@3 e1@2 e1@3 e1@5]
  >`,
  B: `<
    [b1@6 b1@2 b1@5 b1@2 ~]
    [f#1@3 f#1@2 ~ f#1@2 ~@2 f#1@2 ~@2 f#1@2]
    [c#1@6 c#1@2 c#1@5 c#1@2 ~]
    [f#1@3 f#1@2 ~ f#1@2 f#1@4 g1@2 ~@2]
  >`,
  B2: `<
    [d1@6 d1@2 d1@5 d1@2 ~]
    [e1@3 e1@2 ~ e1@2 ~@2 e1@2 ~@2 e1@2]
    [f#1@6 f#1@2 f#1@5 f#1@2 ~]
    [c#1@3 c#1@2 ~ c#1@2 c#1@4 d1@2 ~@2]
  >`,
  F: `<
    [d1@2 d1 ~ d1@2 d1@2 d1@2 d1 ~ d1@2 d1@2]
    [e1@2 e1@2 e1@2 e1 ~ e1@2 e1 ~ e1@2 e1@2]
    [c#1 ~ c#1@2 c#1@2 c#1@2 c#1 ~ c#1@2 c#1@2 c#1@2]
    [f#1@2 f#1@2 f#1@2 f#1@2 f#1@3 f#1@2 ~ f#1@2]
  >`,
  F2: `<
    [b1@2 b1 ~ b1@2 b1@2 b1@2 b1 ~ b1@2 b1@2]
    [e1@2 e1@2 e1@2 e1 ~ e1@2 e1 ~ e1@2 e1@2]
    [f#1 ~ f#1@2 f#1@2 f#1@2 f#1 ~ f#1@2 f#1@2 f#1@2]
    [c#1@2 c#1@2 c#1@2 c#1@2 c#1@3 c#1@2 ~ c#1@2]
  >`,
})).layer((x) => x.s('iron_machine').gain(.33), (x) => x.s('iron_slam').withHap(hold(2.4)).gain(.39)).orbit(BUS.sub).postgain(1)

pulse: note(part({
  I: "<[d1@3 d1 d1@2 d1@2] [e1@3 e1 e1@4] [f#1@3 f#1 f#1@4] [c#1@3 c#1 c#1@2 d1@2]>",
  I2: "<[d1@3 d1 d1@2 d1@2] [e1@3 e1 e1@4] [f#1@3 f#1 f#1@4] [e1@3 e1 e1@2 f1@2]>",
  V: "<[f#1@3 f#1 f#1@2 f#1@2] [c#1@3 c#1 c#1@4] [d1@3 d1 d1@2 d1@2] [e1@3 e1 e1@4]>",
  V2: "<[b1@3 b1 b1@2 b1@2] [f#1@3 f#1 f#1@4] [c#1@3 c#1 c#1@2 c#1@2] [c#1@3 c#1 c#1@4]>",
  C: "<[d1@3 d1 d1@2 d1@2] [e1@3 e1 e1@2 e1@2] [c#1@3 c#1 c#1@2 c#1@2] [f#1@3 f#1 f#1@2 g1@2]>",
  C2: "<[c#1@3 c#1 c#1@2 c#1@2] [d1@3 d1 d1@2 d1@2] [b1@3 b1 b1@2 b1@2] [c#1@3 c#1 c#1@2 d1@2]>",
  H: "<[d1@3 d1 d1@4] [e1@3 e1 e1@2 e1@2] [f#1@3 f#1@3 f#1@2] [c#1@3 c#1 c#1@4]>",
  H2: "<[d1@3 d1 d1@4] [e1@3 e1 e1@2 e1@2] [a1@3 a1@3 a1@2] [e1@3 e1 e1@4]>",
  B: "<[b1@3 b1 b1@4] [f#1@3 f#1@5] [c#1@3 c#1 c#1@4] [f#1@3 f#1 f#1@2 g1@2]>",
  B2: "<[d1@3 d1 d1@4] [e1@3 e1@5] [f#1@3 f#1 f#1@4] [c#1@3 c#1 c#1@2 d1@2]>",
  F: "<[d1@3 d1 d1@2 d1@2] [e1@3 e1 e1@2 e1@2] [c#1@3 c#1 c#1@2 c#1@2] [f#1@3 f#1 f#1@4]>",
  F2: "<[b1@3 b1 b1@2 b1@2] [e1@3 e1 e1@2 e1@2] [f#1@3 f#1 f#1@2 f#1@2] [c#1@3 c#1 c#1@4]>",
})).s('iron_slam').withHap(hold(3.2)).gain(.56).orbit(BUS.pulse).postgain(1)

blastKick: s(part({
  I: `<
    [~ iron_kick iron_kick ~@6 iron_kick iron_kick ~@5]
    [~ iron_kick iron_kick ~@7 iron_kick ~@5]
    [~ iron_kick ~@2 iron_kick iron_kick ~ iron_kick ~ iron_kick iron_kick ~ iron_kick ~@2 iron_kick]
    [~ iron_kick iron_kick iron_kick ~@5 iron_kick ~ iron_kick ~@4]
  >`,
  V: `<
    [~@3 iron_kick ~@7 iron_kick ~@4]
    [~ iron_kick ~ iron_kick ~@6 iron_kick ~@5]
    [~@3 iron_kick ~ iron_kick ~ iron_kick ~@3 iron_kick ~ iron_kick ~ iron_kick]
    [~ iron_kick iron_kick ~@6 iron_kick iron_kick ~@5]
  >`,
  C: `<
    [~ iron_kick ~ iron_kick ~@5 iron_kick ~ iron_kick ~@4]
    [~ iron_kick ~@7 iron_kick ~@6]
    [~ iron_kick ~ iron_kick ~ iron_kick ~@3 iron_kick ~ iron_kick ~ iron_kick ~@2]
    [~@3 iron_kick ~@5 iron_kick ~ iron_kick ~@4]
  >`,
  H: `<
    [~ iron_kick iron_kick iron_kick ~@5 iron_kick iron_kick ~@5]
    [~ iron_kick iron_kick ~@6 iron_kick iron_kick iron_kick ~@4]
    [~ iron_kick ~ iron_kick ~ iron_kick ~ iron_kick iron_kick iron_kick ~ iron_kick ~ iron_kick ~ iron_kick]
    [~ iron_kick iron_kick ~@6 iron_kick iron_kick ~@5]
  >`,
  B: `<
    ~!2
    [~ iron_kick iron_kick iron_kick iron_kick iron_kick ~ iron_kick ~ iron_kick iron_kick iron_kick iron_kick ~ iron_kick iron_kick]
    ~
  >`,
  F: `<
    [~ iron_kick ~@7 iron_kick ~@6]
    [~ iron_kick ~ iron_kick ~@5 iron_kick ~@6]
    [~@3 iron_kick ~ iron_kick ~ iron_kick ~@3 iron_kick ~ iron_kick ~ iron_kick]
    [~ iron_kick ~ iron_kick ~@5 iron_kick iron_kick ~@5]
  >`,
})).gain("[.49 .43]*8").orbit(BUS.blast).postgain(1)

blastCrash: s(part({
  I: "iron_crash*4",
  V: 'I',
  C: 'I',
  H: 'I',
  B: "iron_crash*2",
  F: 'I',
})).gain(.1909).pan(.6594).orbit(BUS.blast).postgain(1)

tremolo: note(part({
  V: `<
    [f#3 f#3 f#3 f#3 f#3 f#3 c#4 f#3 f#3 f#3 f#3 f#3 f#3 f#3 c#4 f#3]
    [c#3 c#3 c#3 c#3 c#3 c#3 g#3 c#3 c#3 c#3 c#3 c#3 c#3 c#3 g#3 c#3]
    [d3 d3 d3 d3 d3 d3 a3 d3 d3 d3 d3 d3 d3 d3 a3 d3]
    ~
  >`,
  V2: `<
    [b2 b2 b2 b2 b2 b2 f#3 b2 b2 b2 b2 b2 b2 b2 f#3 b2]
    [f#3 f#3 f#3 f#3 f#3 f#3 c#4 f#3 f#3 f#3 f#3 f#3 f#3 f#3 c#4 f#3]
    [c#3 c#3 c#3 c#3 c#3 c#3 g#3 c#3 c#3 c#3 c#3 c#3 c#3 c#3 g#3 c#3]
    ~
  >`,
  C: `<
    [d3 d3 d3 d3 d3 d3 a3 d3 d3 d3 d3 d3 d3 d3 a3 d3]
    [e3 e3 e3 e3 e3 e3 b3 e3 e3 e3 e3 e3 e3 e3 b3 e3]
    [c#3 c#3 c#3 c#3 c#3 c#3 g#3 c#3 c#3 c#3 c#3 c#3 c#3 c#3 g#3 c#3]
    ~
  >`,
  C2: `<
    [c#3 c#3 c#3 c#3 c#3 c#3 g#3 c#3 c#3 c#3 c#3 c#3 c#3 c#3 g#3 c#3]
    [d3 d3 d3 d3 d3 d3 a3 d3 d3 d3 d3 d3 d3 d3 a3 d3]
    [b2 b2 b2 b2 b2 b2 f#3 b2 b2 b2 b2 b2 b2 b2 f#3 b2]
    ~
  >`,
  F: 'C',
  F2: `<
    [b2 b2 b2 b2 b2 b2 f#3 b2 b2 b2 b2 b2 b2 b2 f#3 b2]
    [e3 e3 e3 e3 e3 e3 b3 e3 e3 e3 e3 e3 e3 e3 b3 e3]
    [f#3 f#3 f#3 f#3 f#3 f#3 c#4 f#3 f#3 f#3 f#3 f#3 f#3 f#3 c#4 f#3]
    ~
  >`,
})).s('iron_eight_mute').side(1).gain("[.1202 .1527]*8").pan(.6037).orbit(BUS.blast).postgain(1)

kick: s(part({
  I: `<
    [iron_kick ~@2 iron_kick ~@2 iron_kick ~ iron_kick ~@2 iron_kick ~@2 iron_kick ~]
    [iron_kick ~@2 iron_kick ~@2 iron_kick ~ iron_kick iron_kick ~ iron_kick ~@2 iron_kick ~]
    [iron_kick ~ iron_kick iron_kick ~@2 iron_kick ~ iron_kick ~@2 iron_kick ~ iron_kick iron_kick ~]
    [iron_kick ~@4 iron_kick iron_kick ~ iron_kick ~ iron_kick ~@3 iron_kick ~]
  >`,
  V: `<
    [iron_kick iron_kick iron_kick ~@3 iron_kick ~ iron_kick iron_kick iron_kick ~@5]
    [iron_kick ~ iron_kick ~@3 iron_kick ~ iron_kick iron_kick ~ iron_kick ~ iron_kick ~@2]
    [iron_kick iron_kick iron_kick ~@3 iron_kick ~ iron_kick iron_kick iron_kick ~@3 iron_kick ~]
    [iron_kick ~@2 iron_kick ~@2 iron_kick ~ iron_kick ~@2 iron_kick ~@4]
  >`,
  C: `<
    [iron_kick ~ iron_kick ~@3 iron_kick iron_kick iron_kick ~ iron_kick ~@3 iron_kick iron_kick]
    [iron_kick ~ iron_kick iron_kick ~@2 iron_kick ~ iron_kick ~ iron_kick iron_kick ~@2 iron_kick ~]
    [iron_kick ~ iron_kick ~@3 iron_kick iron_kick iron_kick ~ iron_kick ~@3 iron_kick iron_kick]
    [iron_kick iron_kick iron_kick ~@2 iron_kick iron_kick ~ iron_kick ~ iron_kick ~@3 iron_kick ~]
  >`,
  H: `<
    [iron_kick ~@5 iron_kick ~ iron_kick ~@2 iron_kick ~@2 iron_kick ~]
    [iron_kick ~@2 iron_kick ~@2 iron_kick ~ iron_kick ~@5 iron_kick ~]
    [iron_kick iron_kick ~ iron_kick ~ iron_kick ~ iron_kick]
    [iron_kick ~@2 iron_kick ~@2 iron_kick ~ iron_kick ~@2 iron_kick ~@4]
  >`,
  B: `<
    [iron_kick ~@5 iron_kick ~ iron_kick ~@4 iron_kick ~@2]
    [iron_kick ~@2 iron_kick ~@2 iron_kick ~@3 iron_kick ~@2 iron_kick iron_kick ~]
    [iron_kick ~@5 iron_kick ~ iron_kick ~@4 iron_kick ~@2]
    [iron_kick ~@2 iron_kick ~@2 iron_kick ~ iron_kick ~@3 iron_kick ~@3]
  >`,
  F: `<
    [iron_kick ~ iron_kick iron_kick ~@2 iron_kick ~ iron_kick ~ iron_kick iron_kick ~@2 iron_kick ~]
    [iron_kick ~ iron_kick ~@3 iron_kick iron_kick iron_kick ~ iron_kick iron_kick ~@2 iron_kick ~]
    [iron_kick iron_kick iron_kick ~@3 iron_kick ~ iron_kick iron_kick iron_kick ~@3 iron_kick ~]
    [iron_kick ~ iron_kick ~@3 iron_kick ~ iron_kick ~@2 iron_kick ~ iron_kick iron_kick ~]
  >`,
})).layer((x) => x.orbit(BUS.kit), (x) => x.orbit(BUS.oldKit)).gain("[.56 .445]*8").postgain(1)

hats: s(part({
  I: "iron_hat iron_hat iron_hat iron_open iron_hat iron_hat iron_hat iron_open",
  V: 'I',
  C: 'I',
  H: 'I',
  B: 'I',
  F: 'I',
})).layer((x) => x.orbit(BUS.kit), (x) => x.orbit(BUS.oldKit)).gain("[.263 .263 .181 .263]*4").pan(.3828).postgain(1)

snare: s(part({
  I: "~ iron_snare ~ iron_snare",
  V: "~ iron_snare",
  C: 'I',
  H: 'I',
  B: 'V',
  F: 'I',
})).layer((x) => x.orbit(BUS.kit), (x) => x.orbit(BUS.oldKit)).gain(.51).postgain(1)

crash: s(part({
  I: "<iron_crash ~!3>",
  V: 'I',
  C: 'I',
  H: 'I',
  B: 'I',
  F: 'I',
})).layer((x) => x.orbit(BUS.kit), (x) => x.orbit(BUS.oldKit)).gain(.5233).pan("<.6594!4 .3406 .6594!3>").postgain(1)

toms: s(part({
  I: "<~!3 [~@13 iron_tom iron_tom iron_tom]>",
  V: 'I',
  C: 'I',
  H: 'I',
  B: 'I',
  F: 'I',
})).layer((x) => x.orbit(BUS.kit), (x) => x.orbit(BUS.oldKit)).gain("[.3394 .3394 .4271 .5148]*4").pan("[.3146 .3146 .5 .6854]*4").postgain(1)

bass: note(part({
  I: `<
    [d2@3 d2 d2@2 d2@2 d2@3 d2 d2@2 d2@2]
    [e1@3 e1@3 e1@2 e1 e1@2 e1@3 e1@2]
    [f#1@2 f#1 f#1@3 f#1@2 f#1@3 f#1@2 f#1 f#1@2]
    [c#2@5 c#2 c#2@2 c#2@2 c#2@2 d2@2 c#2@2]
  >`,
  I2: `<
    [d2@3 d2 d2@2 d2@2 d2@3 d2 d2@2 d2@2]
    [e1@3 e1@3 e1@2 e1 e1@2 e1@3 e1@2]
    [f#1@2 f#1 f#1@3 f#1@2 f#1@3 f#1@2 f#1 f#1@2]
    [e1@5 e1 e1@2 e1@2 e1@2 f1@2 e1@2]
  >`,
  V: `<
    [f#1 f#1 f#1@2 f#1@2 f#1@2 f#1 f#1 f#1@2 f#1@2 ~@2]
    [c#2@2 c#2@2 ~@2 c#2@2 c#2 c#2@2 c#2@2 c#2@2 ~]
    [d2 d2 d2@2 d2@2 d2@2 d2 d2 d2@2 d2@2 d2@2]
    [e1@3 e1@2 ~ e1@2 e1@3 e1@2 ~@3]
  >`,
  V2: `<
    [b1 b1 b1@2 b1@2 b1@2 b1 b1 b1@2 b1@2 ~@2]
    [f#1@2 f#1@2 ~@2 f#1@2 f#1 f#1@2 f#1@2 f#1@2 ~]
    [c#2 c#2 c#2@2 c#2@2 c#2@2 c#2 c#2 c#2@2 c#2@2 c#2@2]
    [c#2@3 c#2@2 ~ c#2@2 c#2@3 c#2@2 ~@3]
  >`,
  C: `<
    [d2@2 d2@2 d2@2 d2 d2 d2@2 d2@2 d2@2 d2 d2]
    [e1@2 e1 e1 e1@2 e1@2 e1@2 e1 e1 e1@2 e1@2]
    [c#2@2 c#2@2 c#2@2 c#2 c#2 c#2@2 c#2@2 c#2@2 c#2 c#2]
    [f#1 f#1 f#1@2 f#1 f#1 f#1@2 f#1@2 f#1@2 g1@2 f#1@2]
  >`,
  C2: `<
    [c#2@2 c#2@2 c#2@2 c#2 c#2 c#2@2 c#2@2 c#2@2 c#2 c#2]
    [d2@2 d2 d2 d2@2 d2@2 d2@2 d2 d2 d2@2 d2@2]
    [b1@2 b1@2 b1@2 b1 b1 b1@2 b1@2 b1@2 b1 b1]
    [c#2 c#2 c#2@2 c#2 c#2 c#2@2 c#2@2 c#2@2 d2@2 c#2@2]
  >`,
  H: `<
    [d2@4 d2@2 d2@2 d2@3 d2@3 d2@2]
    [e1@3 e1@3 e1@2 e1@4 e1@2 e1@2]
    [f#1 f#1 f#1 f#1@2 f#1 f#1 f#1]
    [c#2@3 c#2@3 c#2@2 c#2@3 c#2@5]
  >`,
  H2: `<
    [d2@4 d2@2 d2@2 d2@3 d2@3 d2@2]
    [e1@3 e1@3 e1@2 e1@4 e1@2 e1@2]
    [a1 a1 a1 a1@2 a1 a1 a1]
    [e1@3 e1@3 e1@2 e1@3 e1@5]
  >`,
  B: `<
    [b1@6 b1@2 b1@5 b1@2 ~]
    [f#1@3 f#1@2 ~ f#1@2 ~@2 f#1@2 ~ f#1 f#1@2]
    [c#2@6 c#2@2 c#2@5 c#2@2 ~]
    [f#1@3 f#1@2 ~ f#1@2 f#1@4 g1@2 ~@2]
  >`,
  B2: `<
    [d2@6 d2@2 d2@5 d2@2 ~]
    [e1@3 e1@2 ~ e1@2 ~@2 e1@2 ~ e1 e1@2]
    [f#1@6 f#1@2 f#1@5 f#1@2 ~]
    [c#2@3 c#2@2 ~ c#2@2 c#2@4 d2@2 ~@2]
  >`,
  F: `<
    [d2@2 d2 d2 d2@2 d2@2 d2@2 d2 d2 d2@2 d2@2]
    [e1@2 e1@2 e1@2 e1 e1 e1@2 e1 e1 e1@2 e1@2]
    [c#2 c#2 c#2@2 c#2@2 c#2@2 c#2 c#2 c#2@2 c#2@2 c#2@2]
    [f#1@2 f#1@2 f#1@2 f#1@2 f#1@3 f#1@2 f#1 f#1@2]
  >`,
  F2: `<
    [b1@2 b1 b1 b1@2 b1@2 b1@2 b1 b1 b1@2 b1@2]
    [e1@2 e1@2 e1@2 e1 e1 e1@2 e1 e1 e1@2 e1@2]
    [f#1 f#1 f#1@2 f#1@2 f#1@2 f#1 f#1 f#1@2 f#1@2 f#1@2]
    [c#2@2 c#2@2 c#2@2 c#2@2 c#2@3 c#2@2 c#2 c#2@2]
  >`,
})).s('iron_bass').layer((x) => x.orbit(BUS.kit), (x) => x.orbit(BUS.oldKit)).gain("[.33 .22]*8").postgain(1)

chip: note(part({
  I: `<
    [e4@2 c#4 e4@2 f#4 a4@2]
    [g#4@5 ~ e4@2 b3@4 c#4@4]
    [c#4@2 a3 c#4@2 e4 c#4@2]
    [g#3@4 b3@4 c#4@5 ~@3]
  >`,
  I2: `<
    [e4@2 c#4 e4@2 f#4 a4@2]
    [b4@4 g#4@2 e4@4 f#4@5 ~]
    [a4@4 g#4@4 f#4@5 ~@3]
    [~@4 e4@2 b3@2 c#4@5 ~@3]
  >`,
  H: 'I',
  H2: 'I2',
  F: 'I',
  F2: `<
    [e4@2 c#4 e4@2 f#4 a4@2]
    [b4@4 g#4@2 e4@4 f#4@5 ~]
    [a4@4 g#4@4 f#4@5 ~@3]
    [~@4 e4@2 ~@2 c#4@5 ~@3]
  >`,
})).s('iron_chip').gain(.1768).pan(.4521).orbit(BUS.chip).postgain(1)

chipEcho: note(part({
  I: "<[~ e5 ~ ~ e5 ~ ~ a5] [~ g#5 ~ ~ ~ b4 ~ c#5] [~ c#5 ~ ~ c#5 ~ ~ c#5] [~ g#4 ~ b4 ~ c#5 ~ ~]>",
  I2: "<[~ e5 ~ ~ e5 ~ ~ a5] [~ b5 ~ ~ e5 ~ f#5 ~] [~ a5 ~ g#5 ~ f#5 ~ ~] [~ ~ ~ ~ ~ c#5 ~ ~]>",
  H: 'I',
  H2: 'I2',
  F: 'I',
  F2: 'I2',
})).s('iron_chip').duty(.48).gain(.08485).pan(.607).orbit(BUS.chip).postgain(1)

chipArp: note(part({
  V: `<
    [a3@2 e4 ~ c#4@2 g#4 ~ e4@2 c#4 ~ a3@2 e4 ~]
    [g#3@2 c#4 ~ b3@2 e4 ~ c#4@2 b3 ~ g#3@2 c#4 ~]
    [a3@2 e4 ~ c#4@2 f#4 ~ e4@2 c#4 ~ a3@2 e4 ~]
    [g#3@2 d4 ~ b3@2 e4 ~ d4@2 b3 ~ g#3@2 d4 ~]
  >`,
  V2: `<
    [f#3@2 c#4 ~ a3@2 d4 ~ c#4@2 a3 ~ f#3@2 c#4 ~]
    [a3@2 e4 ~ c#4@2 g#4 ~ e4@2 c#4 ~ a3@2 e4 ~]
    [g#3@2 c#4 ~ b3@2 e4 ~ c#4@2 b3 ~ g#3@2 c#4 ~]
    [g#3@2 c#4 ~ c4@2 f4 ~ c#4@2 c4 ~ g#3@2 c#4 ~]
  >`,
  C: `<
    [a3@2 e4 ~ c#4@2 f#4 ~ e4@2 c#4 ~ a3@2 e4 ~]
    [g#3@2 d4 ~ b3@2 e4 ~ d4@2 b3 ~ g#3@2 d4 ~]
    [g#3@2 c#4 ~ b3@2 e4 ~ c#4@2 b3 ~ g#3@2 c#4 ~]
    [a3@2 e4 ~ c#4@2 g#4 ~ e4@2 c#4 ~ a3@2 e4 ~]
  >`,
  C2: `<
    [g#3@2 c#4 ~ b3@2 e4 ~ c#4@2 b3 ~ g#3@2 c#4 ~]
    [a3@2 e4 ~ c#4@2 f#4 ~ e4@2 c#4 ~ a3@2 e4 ~]
    [f#3@2 c#4 ~ a3@2 d4 ~ c#4@2 a3 ~ f#3@2 c#4 ~]
    [g#3@2 c#4 ~ c4@2 f4 ~ c#4@2 c4 ~ g#3@2 c#4 ~]
  >`,
  B: `<
    [f#3@2 ~@4 d4 ~@5 f#3@2 ~@2]
    [a3@2 ~@4 g#4 ~@5 a3@2 ~@2]
    [g#3@2 ~@4 e4 ~@5 g#3@2 ~@2]
    [a3@2 ~@4 g#4 ~@5 a3@2 ~@2]
  >`,
  B2: `<
    [a3@2 ~@4 f#4 ~@5 a3@2 ~@2]
    [g#3@2 ~@4 e4 ~@5 g#3@2 ~@2]
    [a3@2 ~@4 g#4 ~@5 a3@2 ~@2]
    [g#3@2 ~@4 f4 ~@5 g#3@2 ~@2]
  >`,
})).s('iron_chip').gain(.1485).pan("[.6594 .6594 .3406 .6594]*4").orbit(BUS.chip).postgain(1)

chipRun: note(part({
  I2: "<~!3 [~@8 c#5 c5 a4 g#4 f#4 f4 e4 c#4]>",
  V2: 'I2',
  C2: 'I2',
  H2: 'I2',
  B2: 'I2',
  F2: 'I2',
})).s('iron_chip').duty(.5).gain(.1245).pan(.5804).orbit(BUS.chip).postgain(1)

industrial: note(part({
  I2: "<~!3 [~@8 c#4@5 ~@3]>",
  H: "<[e4@2 c#4 e4@2 f#4 a4@2] ~!3>",
  H2: "<~!2 [a4@4 g#4@4 f#4@5 ~@3] [~@4 e4@2 b3@2 c#4@5 ~@3]>",
  F2: "<~ [b4@4 g#4@2 e4@4 f#4@5 ~] [a4 g#4 ~ ~] ~>",
})).s('iron_industrial').accent("[1 0 0 0]*4").withHap(sweep).gain(.1768).pan(.4838).glide(part({
  I2: "<~!3 [~@8 -2@5 ~@3]>",
  H: "<[-3@2 3 -3@2 -2 -3@2] ~!3>",
  H2: "<~!2 [-3@4 1@4 2@5 ~@3] [~@4 2@2 4@2 -2@5 ~@3]>",
  F2: "<~ [-2@4 3@2 4@4 -2@5 ~] [-3 1 ~ ~] ~>",
})).orbit(BUS.industrial).postgain(1)

industrialEcho: note(part({
  I2: "<~!3 [~ ~ ~ ~ ~ c#5 ~ ~]>",
  H: "<[~ e5 ~ ~ e5 ~ ~ a5] ~!3>",
  H2: "<~!2 [~ a5 ~ g#5 ~ f#5 ~ ~] [~ ~ ~ ~ ~ c#5 ~ ~]>",
  F2: "<~ [~ b5 ~ ~ e5 ~ f#5 ~] [~ a5 ~ g#5 ~ ~ ~ ~] ~>",
})).s('iron_industrial').accent("[1 0 0 0]*4").withHap(sweep).gain(.08485).pan(.5358).orbit(BUS.industrial).postgain(1)

industrialArp: note(part({
  V: `<
    [a3@2 e4 ~ c#4@2 g#4 ~ e4@2 c#4 ~ a3@2 e4 ~]
    [g#3@2 c#4 ~ b3@2 e4 ~ c#4@2 b3 ~ g#3@2 c#4 ~]
    ~!2
  >`,
  V2: `<
    [f#3@2 c#4 ~ a3@2 d4 ~ c#4@2 a3 ~ f#3@2 c#4 ~]
    [a3@2 e4 ~ c#4@2 g#4 ~ e4@2 c#4 ~ a3@2 e4 ~]
    ~!2
  >`,
  C2: `<
    [g#3@2 c#4 ~ b3@2 e4 ~ c#4@2 b3 ~ g#3@2 c#4 ~]
    [a3@2 e4 ~ c#4@2 f#4 ~ e4@2 c#4 ~ a3@2 e4 ~]
    ~
    [~@8 c#4@2 c4 ~ g#3@2 c#4 ~]
  >`,
  B: "<~!2 [g#3@2 ~@4 e4 ~@5 g#3@2 ~@2] [a3@2 ~@4 g#4 ~@5 a3@2 ~@2]>",
  B2: "<~!3 [g#3@2 ~@4 f4 ~@5 g#3@2 ~@2]>",
})).s('iron_industrial').accent("[1 0 0 0]*4").withHap(sweep).gain(.1485).pan("[.5522 .5522 .4478 .5522]*4").glide(part({
  V: "<[4@2 -4 ~ 3@2 -4 ~ 4@2 3 ~ 4@2 -4 ~] [4@2 -4 ~ 2@2 -4 ~ 3@2 2 ~ 3@2 -4 ~] ~!2>",
  V2: "<[4@2 -4 ~ 4@2 -4 ~ 1@2 4 ~ 3@2 -4 ~] [4@2 -4 ~ 3@2 -4 ~ 4@2 3 ~ 4@2 -4 ~] ~!2>",
  C2: `<
    [4@2 -4 ~ 2@2 -4 ~ 3@2 2 ~ 3@2 -4 ~]
    [4@2 -4 ~ 3@2 -4 ~ 2@2 3 ~ 4@2 -4 ~]
    ~
    [~@8 4@2 1 ~ 4@2 -4 ~]
  >`,
  B: "<~!2 [1@2 ~@4 -4 ~@5 4@2 ~@2] [-1@2 ~@4 -4 ~@5 4@2 ~@2]>",
  B2: "<~!3 [1@2 ~@4 -4 ~@5 4@2 ~@2]>",
})).orbit(BUS.industrial).postgain(1)

industrialRun: note(part({
  I2: "<~!3 [~@8 c#5 c5 a4 g#4 f#4 f4 e4 c#4]>",
  C2: 'I2',
  H2: 'I2',
  B2: 'I2',
})).s('iron_industrial').accent("[1 0 0 0]*4").withHap(sweep).gain(.1245).pan(.5271).glide("[-4 1 3 1 2 1 1 3]*2").orbit(BUS.industrial).postgain(1)

leadGuitar: note(part({
  H: `<
    [e4@2 c#4 e4@2 f#4 a4@2]
    [g#4@5 ~ e4@2 b3@4 c#4@4]
    [c#4@2 a3 c#4@2 e4 c#4@2]
    [g#3@4 b3@4 c#4@5 ~@3]
  >`,
  H2: "~",
  F2: "<~!2 [a4@4 g#4@4 f#4@5 ~@3] ~>",
})).s('iron_electric').withHap(place).gain(1.414).pan(.4745).orbit(BUS.electric).postgain(1)

leadGuitarOctave: note(part({
  H: "<[~ e5 ~ ~ e5 ~ ~ a5] [~ g#5 ~ ~ ~ b4 ~ c#5] [~ c#5 ~ ~ c#5 ~ ~ c#5] [~ g#4 ~ b4 ~ c#5 ~ ~]>",
  H2: "~",
  F2: "<~!2 [~ a5 ~ g#5 ~ f#5 ~ ~] ~>",
})).s('iron_electric_octave').withHap(place).gain(1.414).pan(.6104).orbit(BUS.electric).postgain(1)

didge: note(part({
  I: "c#2/4",
  I2: "c#2/4",
  B: "c#2/4",
  B2: "c#2/4",
})).s('didge').n("<0 1>/4").clip(1).release(.4).gain(2.2).orbit(BUS.didge).postgain(1)

didgeBeat: s(part({
  V: "<[didge_toot ~ ~ didge_tap didge_tap ~ didge_tap ~ didge_toot ~ ~ didge_tap didge_tap ~ didge_tap ~]!3 [didge_toot ~ ~ didge_tap didge_tap ~ didge_tap ~ didge_bark ~ ~ ~ ~ ~ ~ ~]>",
  V2: "<[~@2 didge_tap ~@3 didge_tap ~ didge_toot ~@7] [didge_toot ~ didge_tap ~@5 didge_tap ~@2 didge_tap ~@4] [~@4 didge_tap ~ didge_tap ~ didge_toot ~@7] [didge_bark ~@15]>",
  C: "<[didge_toot ~ ~ ~ didge_tap ~ ~ ~ didge_toot ~ ~ ~ didge_tap ~ ~ ~]!3 [didge_toot ~ ~ ~ didge_bark ~ ~ ~ ~ ~ ~ ~ ~ ~ ~ ~]>",
  C2: "<[didge_toot ~@5 didge_tap didge_tap ~@6 didge_tap didge_tap] [didge_toot ~@3 didge_tap ~@5 didge_tap didge_tap ~@4] [didge_toot ~@5 didge_tap didge_tap ~@8] [~@8 didge_bark ~@7]>",
  H: "<~ [~@8 didge_toot ~@3 didge_tap ~ didge_tap ~] ~ [didge_toot ~@2 didge_tap ~@2 didge_tap ~ didge_bark ~@7]>",
  H2: "<[didge_toot ~@3 didge_tap ~ didge_tap ~ didge_toot ~@7] [didge_toot ~@2 didge_tap ~@2 didge_tap ~ didge_toot ~@7] [didge_toot ~ didge_tap ~ didge_tap ~@5 didge_tap ~ didge_tap ~@3] [didge_bark ~@15]>",
  F2: "<[didge_toot ~ ~ didge_tap didge_tap ~ didge_tap ~ didge_toot ~ ~ didge_tap didge_tap ~ didge_tap ~]!3 [didge_bark ~ ~ ~ ~ ~ ~ ~ ~ ~ ~ ~ ~ ~ ~ ~]>",
})).n(irand(2)).gain(2.4).fmap((value) => ({...value, gain: value.gain * ({didge_toot: .9, didge_tap: .55, didge_bark: 1}[value.s] ?? 1)})).orbit(BUS.didge).postgain(1)

scene: s('ot_scene').n(arrange(...FORM.map((name, i) => [4, pure(i)])))

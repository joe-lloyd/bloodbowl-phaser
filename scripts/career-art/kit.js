const C = {
  cream: "#d6bc95", crimson: "#a3242a", leather: "#5c3a2a", tan: "#8a5836", dark: "#38292a", brass: "#d29a38", bone: "#e8d8b8",
  creamS: "#8a6a58", creamD: "#5e4238", redS: "#7a3a44", redD: "#4d2430", leatherS: "#7a5a55", darkS: "#6a5458",
};
const idt = xf();
const pt = (T, x, y) => { const q = T([{ x, y }])[0]; return [q.x, q.y]; };
const mud = { n: 34, size: [2, 8], colors: ["#8d6a48", "#7a5638", "#a98a63"], alpha: 0.55 };
const scuff = { n: 60, size: [1.5, 9], colors: ["#a8754a", "#8a5c3a", "#2a1a16", "#c08a58"], alpha: 0.6, flat: 0.35 };

const cream = (o = {}) => ({ fill: C.cream, shade: C.creamS, dark: C.creamD, speck: mud, ...o });
const crimson = (o = {}) => ({ fill: C.crimson, shade: C.redS, dark: C.redD, speck: { n: 30, size: [1, 5], colors: ["#7a171c", "#bd3a38"], alpha: 0.5 }, rimColor: "#ff9a4c", ...o });
const hide = (o = {}) => ({ fill: C.leather, shade: C.leatherS, dark: "#4b3434", speck: scuff, rimColor: "#f0a350", cast: [9, 8], ...o });

function rivet(A, x, y, r = 4.2) {
  A.part(`${x - r},${y} ${x},${y - r} ${x + r},${y} ${x},${y + r}`, { fill: C.brass, shade: "#8a5a40", cast: [1.6, 1.8], rim: null, line: 2 });
}

function buckle(A, T, x0, y0, x1, y1, k = 9) {
  const o = T(`${x0},${y0 + 8} ${x0 + 8},${y0} ${x1 - 8},${y0} ${x1},${y0 + 8} ${x1},${y1 - 8} ${x1 - 8},${y1} ${x0 + 8},${y1} ${x0},${y1 - 8}`);
  A.part(o, { fill: C.brass, shade: "#8a5638", dark: "#5a3428", cast: [4, 4], rim: [3, 2], rimColor: "#ffe39a", line: 4 });
  A.part(T(`${x0 + k},${y0 + k}! ${x1 - k},${y0 + k}! ${x1 - k},${y1 - k}! ${x0 + k},${y1 - k}!`), { fill: "#3a2620", shade: null, rim: null, line: 3 });
  A.stroke(T(`${x0 + 4},${(y0 + y1) / 2} ${x1 - k - 2},${(y0 + y1) / 2 - 2}`), 7, { color: INK, taper: [0.7, 0.4] });
  A.stroke(T(`${x0 + 5},${(y0 + y1) / 2} ${x1 - k - 4},${(y0 + y1) / 2 - 2}`), 4, { color: "#e4b653", taper: [0.7, 0.4] });
}

function laces(A, T, L, Rr) {
  const pair = (a, b) => {
    const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 + 5 };
    A.stroke([a, mid, b], 8, { color: INK, taper: [0.8, 0.8] });
    A.stroke([a, mid, b], 4.6, { color: "#c79a62", taper: [0.8, 0.8] });
  };
  const l = T(L), r = T(Rr);
  for (let i = 0; i < l.length - 1; i++) { pair(l[i], r[i + 1]); pair(r[i], l[i + 1]); }
  for (const q of [...l, ...r]) { A.stroke([{ x: q.x - 4, y: q.y - 1 }, q, { x: q.x + 4, y: q.y + 1 }], 7, { color: "#c79a62", taper: [0.8, 0.8] }); }
  const m = { x: (l[0].x + r[0].x) / 2, y: (l[0].y + r[0].y) / 2 };
  for (const [dx, dy] of [[-28, 16], [28, 14]]) {
    const loop = [{ x: m.x, y: m.y }, { x: m.x + dx * 0.7, y: m.y - 12 }, { x: m.x + dx, y: m.y + dy * 0.3 }, { x: m.x + dx * 0.4, y: m.y + 5 }, { x: m.x, y: m.y + 1 }];
    A.stroke(loop, 8, { color: INK, taper: [0.8, 0.8] }); A.stroke(loop, 4.6, { color: "#c79a62", taper: [0.8, 0.8] });
    const tail = [{ x: m.x, y: m.y }, { x: m.x + dx * 0.5, y: m.y + 20 }, { x: m.x + dx * 0.72, y: m.y + 44 }];
    A.stroke(tail, 7.5, { color: INK, taper: [0.8, 0.5] }); A.stroke(tail, 4.2, { color: "#c79a62", taper: [0.8, 0.5] });
  }
}

function studs(A, T, xs, y) {
  for (const x of xs) A.part(T(`${x - 8},${y}! ${x + 8},${y}! ${x + 5},${y + 19}! ${x - 5},${y + 19}!`), { fill: "#6b4a36", shade: C.leatherS, cast: [4, 0], rim: null, line: 3.4 });
}

function bootFront(A, T = idt) {
  studs(A, T, [252, 296, 340], 1741);
  A.part(T("262,1482! 344,1482! 350,1560 338,1636 342,1684 356,1722! 354,1738! 238,1740! 236,1716 250,1684 256,1636 250,1560"), hide({
    folds: [[T("252,1600 290,1606 306,1596"), 9], [T("346,1580 318,1592 304,1590"), 10], [T("254,1650 280,1652 300,1642"), 8], [T("342,1640 318,1650 304,1646"), 9], [T("250,1560 262,1620 258,1680"), 8]],
    lights: [[T("264,1530 262,1580 270,1620"), "#a5744a", 4, 0.6]],
  }));
  A.part(T("270,1476! 332,1476! 326,1550 330,1640 322,1686! 276,1686! 268,1640 272,1550"), hide({ fill: "#47302a", rim: null, line: 3.4, speck: null }));
  A.part(T("246,1700 262,1682 298,1676 334,1684 352,1704 355,1730! 238,1732!"), hide({ fill: "#80543a", lights: [[T("258,1704 280,1692 306,1690"), "#dca76c", 7, 0.7]], cast: [12, 8] }));
  A.part(T("234,1724! 296,1717 358,1724! 359,1743! 233,1745!"), hide({ fill: "#7b5335", cast: [2, 7], line: 4.5 }));
  laces(A, T, "276,1552 272,1576 270,1600 270,1624 272,1648 276,1670", "324,1552 328,1576 330,1600 330,1624 328,1648 322,1670");
  A.part(T("244,1476! 274,1468! 290,1500 276,1556! 232,1540! 240,1508!"), hide({ fill: "#6a4532", folds: [[T("282,1480 262,1510 262,1550"), 14]] }));
  A.part(T("318,1482! 364,1474! 356,1512 352,1550! 314,1536! 322,1508!"), hide({ fill: "#6a4532", folds: [[T("362,1480 340,1512 340,1546"), 14]] }));
  rivet(A, ...Object.values(T("254,1530")[0]).slice(0, 2)); rivet(A, ...Object.values(T("340,1532")[0]).slice(0, 2));
}

function bootSide(A, T = idt) {
  studs(A, T, [512, 552, 626, 668, 706], 1741);
  A.part(T("498,1500! 586,1506! 592,1560 606,1614 640,1660 690,1676 724,1704 728,1734! 492,1738! 494,1690 508,1640 500,1560"), hide({
    folds: [[T("504,1590 536,1604 566,1592"), 12], [T("506,1636 548,1644 586,1624"), 12], [T("498,1690 540,1680 590,1660"), 12], [T("600,1610 578,1628 560,1626"), 9], [T("520,1720 560,1700 620,1696"), 9]],
    lights: [[T("514,1560 518,1610 512,1660"), "#a5744a", 5, 0.6]],
  }));
  A.part(T("630,1700 648,1678 690,1674 722,1698 729,1728! 628,1732!"), hide({ fill: "#80543a", lights: [[T("652,1692 682,1684 706,1696"), "#dca76c", 7, 0.7]], cast: [12, 8] }));
  A.part(T("496,1690! 530,1670 540,1732! 492,1734!"), hide({ fill: "#6a4532", rim: null, line: 3.4 }));
  A.part(T("488,1726! 610,1722 734,1722! 735,1743! 487,1746!"), hide({ fill: "#7b5335", cast: [2, 7], line: 4.5 }));
  laces(A, T, "546,1556 552,1580 562,1604 574,1626 590,1646 610,1664", "588,1552 594,1574 604,1596 618,1616 634,1634 652,1652");
  A.part(T("488,1494! 546,1490! 574,1506 560,1566! 492,1558! 502,1524!"), hide({ fill: "#6a4532", folds: [[T("566,1500 540,1524 538,1560"), 14]] }));
  A.part(T("578,1504! 606,1492! 612,1530 606,1560! 574,1546!"), hide({ fill: "#6a4532", folds: [[T("606,1496 594,1526 594,1556"), 10]] }));
  rivet(A, ...Object.values(T("536,1544")[0]).slice(0, 2));
}

function wraps(A, T, shape, bands, o = {}) {
  A.part(T(shape), crimson({ cast: [16, 4], folds: bands.map(([d, w]) => [T(d), w]), deep: bands.map(([d, w]) => [T(d), w * 0.4]), lines: bands.map(([d]) => [T(d), 3]), ...o }));
}

function kneePad(A, T) {
  A.part(T("300,1128! 420,1118! 424,1150! 302,1160!"), hide({ fill: C.dark, speck: null, line: 4 }));
  A.part(T("298,1184! 424,1186! 420,1212! 302,1208!"), hide({ fill: C.dark, speck: null, line: 4 }));
  buckle(A, T, 306, 1182, 336, 1212, 7);
  A.part(T("352,1096 396,1084 436,1104 448,1156 434,1210 398,1230 354,1206 338,1150"), hide({
    fill: "#6b452f", cast: [14, 12], line: 5, rim: [6, 4],
    speck: { n: 90, size: [2, 12], colors: ["#b57d4c", "#96633d", "#2b1a15", "#8c5a38"], alpha: 0.6, flat: 0.3 },
    folds: [[T("360,1196 396,1188 432,1200"), 14]], lights: [[T("362,1116 384,1102 410,1104"), "#dca76c", 6, 0.55]],
  }));
  A.contour(curve(T("362,1108 396,1098 426,1114 436,1156 424,1202 398,1216 364,1196 350,1150")), 2.2);
  for (const q of T("354,1120 418,1100 436,1190 366,1208")) rivet(A, q.x, q.y, 3.6);
}

function stripe(T, spine, w) { return ribbon(T(spine), w); }

function legs(A, T = idt, { red = true } = {}) {
  A.part(T("478,840 668,836 680,940! 664,980 672,1040! 654,1064 656,1106! 624,1140! 612,1176! 498,1176! 474,1130! 486,1106 470,1062! 492,980"), cream({
    cast: [22, 8],
    creases: [[pt(T, 500, 850), 78, 70, 6, 240, 30], [pt(T, 480, 1130), -40, 80, 5, 130, 26], [pt(T, 672, 1010), 145, 70, 5, 130, 28], [pt(T, 610, 1160), -110, 90, 5, 110, 22]],
    lines: [[T("512,1060 540,1110 590,1130"), 3], [T("600,900 596,980 570,1040"), 3], [T("650,1000 624,1060 590,1086"), 3]],
  }));
  A.part(T("498,1168! 620,1172! 618,1210 640,1250! 634,1276 656,1312! 632,1364! 580,1380 552,1398! 494,1386! 460,1334! 482,1296 470,1270! 496,1230"), cream({
    cast: [18, 10],
    creases: [[pt(T, 600, 1220), 110, 90, 6, 130, 24], [pt(T, 642, 1340), 185, 60, 4, 120, 22], [pt(T, 480, 1340), -30, 70, 4, 90, 18]],
    lines: [[T("478,1300 520,1340 590,1350"), 3], [T("620,1236 588,1290 552,1322"), 3]],
  }));
  const across = xf({ x: 216, y: 14, sx: 0.88, ox: 394, oy: 1156 });
  kneePad(A, d => T(across(d)));
  A.part(T("352,820 520,840 526,930 498,1036! 480,1050 462,1100! 440,1130! 330,1150! 290,1128! 300,1100 276,1076! 304,1010 294,980! 322,900"), cream({
    cast: [24, 8],
    paint: red ? [[stripe(T, "350,820 330,940 304,1060 306,1140", [22, 26, 24, 20]), C.crimson]] : [],
    creases: [[pt(T, 526, 850), 122, 62, 7, 250, 32], [pt(T, 510, 1010), 150, 50, 4, 150, 28], [pt(T, 296, 1070), 10, 80, 5, 130, 22], [pt(T, 440, 1140), -130, 80, 5, 120, 22]],
    lines: [[T("326,960 366,1010 420,1024"), 3], [T("490,930 450,1000 400,1052"), 3], [T("298,1080 340,1112 400,1116"), 3]],
  }));
  A.part(T("322,1150! 432,1146! 424,1200 440,1240! 422,1270 434,1306! 398,1378! 350,1372 326,1392! 258,1352! 232,1312! 262,1270 252,1240! 300,1210"), cream({
    cast: [20, 10],
    paint: red ? [[stripe(T, "318,1190 288,1260 274,1360", [18, 22, 18]), C.crimson]] : [],
    creases: [[pt(T, 420, 1200), 130, 80, 6, 150, 26], [pt(T, 414, 1330), 190, 60, 4, 130, 22], [pt(T, 246, 1330), -20, 80, 4, 90, 18]],
    lines: [[T("252,1300 300,1326 370,1322"), 3], [T("420,1240 386,1290 350,1320"), 3]],
  }));
  kneePad(A, T);
}

function ball(A, T, seam = true) {
  A.part(T("0,-92 40,-74 62,-32 66,14 50,62 18,92 -18,90 -50,60 -66,12 -60,-36 -36,-76"), {
    fill: "#7d4629", shade: "#7d5550", dark: "#4a302e", cast: [20, 16], rim: [6, 4], line: 5,
    speck: { n: 130, size: [1.5, 6], colors: ["#96592f", "#5c3020", "#a86a3c", "#4a261a"], alpha: 0.55, flat: 0.5 },
    lights: [[T("-44,-40 -34,-62 -14,-78"), "#d89358", 8, 0.55]],
    lines: seam ? [[T("-22,-86 -30,-30 -30,30 -16,86"), 3]] : [],
  });
  if (!seam) return;
  A.stroke(T("8,-62 4,-10 8,52"), 7, { color: INK, taper: [0.6, 0.6] });
  for (let i = 0; i < 6; i++) {
    const y = -52 + i * 20;
    A.stroke(T(`-12,${y + 3} 6,${y - 3} 26,${y}`), 11, { color: INK, taper: [0.8, 0.8] });
    A.stroke(T(`-11,${y + 3} 6,${y - 3} 25,${y}`), 7, { color: C.bone, taper: [0.8, 0.8] });
  }
}

function hips(A, T = idt) {
  A.part(T("368,680! 650,680! 676,800 678,920 600,940 520,900 440,940 330,920 340,800"), cream({ cast: null, rim: null, line: 0, creases: [[pt(T, 520, 700), 90, 90, 8, 220, 30], [pt(T, 530, 900), -90, 80, 6, 130, 24]], lines: [[T("522,700 530,800 524,900"), 4]] }));
}

function pad(A, T, { fur = false } = {}) {
  A.part(T("-110,60 -98,-20 -60,-74 0,-94 60,-80 98,-30 112,40 104,84! 40,56 -40,58 -104,96!"), cream({
    cast: [18, 12], rim: [8, 6], line: 6,
    speck: { n: 44, size: [4, 24], colors: ["#4a352c", "#5d4438", "#3a2822", "#a58a68"], alpha: 0.9, flat: 0.42 },
    creases: [[pt(T, 108, 40), 200, 70, 5, 84, 16], [pt(T, -20, 96), -90, 130, 6, 70, 13]],
    paint: [[T("-112,14 -50,-14 10,-18 70,-8 112,22 114,62 60,30 0,20 -60,24 -114,56"), C.crimson]],
    lights: [[T("-78,-30 -48,-62 -8,-78"), "#fff0cf", 9, 0.6]],
    lines: [[T("-112,16 -50,-12 10,-16 70,-6 112,24"), 3.4], [T("-112,54 -60,24 0,20 60,30 112,60"), 3.4]],
  }));
  A.part(T("-114,62! -40,36 40,34 108,60! 112,94! 40,64 -40,68 -110,104!"), cream({ cast: [3, 9], line: 5, fill: "#d3b68e" }));
  for (const q of T("-92,82 -52,64 -8,54 36,54 76,68 100,80")) rivet(A, q.x, q.y, 3.8);
  if (fur) {
    const edge = curve(T("-114,64! -40,38 40,36 108,62! 112,96! 40,70 -40,74 -110,108!"));
    A.tufts(edge, { len: [12, 26], every: 6, w: 9, color: "#e9d3ac", ink: INK });
  }
}

function sash(A, T, pieces) {
  for (const [d, seed, extra = {}] of pieces) {
    const pts = jag(T(d), 7, 16, seed, extra.from ?? 0.3, extra.to ?? 0.8);
    A.part(pts, crimson({ raw: true, cast: [14, 6], ...extra }));
  }
}

function belt(A, T, d, b) {
  A.part(T(d), hide({ fill: "#51332a", cast: [6, 12], line: 5, rim: [5, 4], speck: { ...scuff, n: 40 } }));
  for (const [x, y] of b.holes ?? []) { const q = T(`${x},${y}`)[0]; rivet(A, q.x, q.y, 4.6); }
  if (b.loop) A.part(T(b.loop), hide({ fill: "#6a4532", line: 4 }));
  buckle(A, T, ...b.at, 11);
}

function finger(A, T, spine, w, { fill, shade = "#9a6a60", nail = null, line = 4.2, rimColor = "#ffcf8a" }) {
  const pts = ribbon(T(spine), [w * 0.95, w, w * 0.86, w * (nail === "claw" ? 0.5 : 0.62)]);
  A.part(pts, { raw: true, fill, shade, cast: [4, 4], rim: [2, 2], rimColor, line });
  const s = P(T(spine)), a = s[s.length - 2], b = s[s.length - 1], l = dist(a, b) || 1, u = { x: (b.x - a.x) / l, y: (b.y - a.y) / l };
  if (nail === "claw") {
    const tip = { x: b.x + u.x * w * 0.95 + u.y * w * 0.1, y: b.y + u.y * w * 0.95 };
    A.part([{ x: b.x - u.y * w * 0.3 - u.x * 3, y: b.y + u.x * w * 0.3 - u.y * 3, c: true }, { ...tip, c: true }, { x: b.x + u.y * w * 0.3 - u.x * 3, y: b.y - u.x * w * 0.3 - u.y * 3, c: true }], { fill: "#d9c39a", shade: "#8a6a58", cast: [2, 2], rim: null, line: 3 });
  } else if (nail) {
    const c = { x: b.x - u.x * w * 0.12, y: b.y - u.y * w * 0.12 };
    A.part([{ x: c.x - u.y * w * 0.26, y: c.y + u.x * w * 0.26 }, { x: c.x + u.x * w * 0.34, y: c.y + u.y * w * 0.34 }, { x: c.x + u.y * w * 0.26, y: c.y - u.x * w * 0.26 }, { x: c.x - u.x * w * 0.3, y: c.y - u.y * w * 0.3 }], { fill: nail, shade: null, rim: null, line: 1.8 });
  }
}

function socks(A, T = idt) {
  wraps(A, T, "494,1372 560,1382 622,1360 612,1420 596,1506! 506,1500! 500,1430", [["494,1400 550,1420 616,1396", 10], ["500,1432 556,1452 610,1424", 10], ["502,1466 556,1482 602,1458", 10], ["610,1380 560,1440 510,1470", 8]]);
  wraps(A, T, "254,1346 330,1366 384,1356 362,1420 350,1484! 260,1484! 254,1420", [["256,1386 310,1404 372,1382", 10], ["256,1420 310,1438 362,1414", 10], ["260,1454 306,1468 352,1448", 10], ["372,1370 320,1420 262,1450", 8]]);
}

function bracer(A, T, d, at) {
  A.part(T(d), hide({ fill: C.dark, line: 4.8 }));
  if (at) buckle(A, T, ...at, 8);
}

Object.assign(globalThis, { C, hips, socks, bracer, cream, crimson, hide, rivet, buckle, laces, bootFront, bootSide, wraps, kneePad, legs, ball, pad, sash, belt, finger, stripe, mud, scuff, idt, pt });

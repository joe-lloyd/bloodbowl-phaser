import { type Board } from "./src/simulation/ai/board";
import { FEATURES, features } from "./src/simulation/ai/evaluate";
import { encodeBoard } from "./scripts/coach/value-net/valueEncoding";
import { GamePhase } from "./src/types/GameState";
const S = 61, G = 25, N = 8;
const AL = 1, AC = 2, MA = 3, ST = 4, AG = 5, AV = 7, ACT = 8, PRO = 9, STU = 10, HOLD = 11, TZN = 12;
const BLOCK = 21, DODGE = 22, SURE_HANDS = 23, TACKLE = 25, NO_BALL = 49;
const BIG = 99;
const bc = (diff: number, ab: boolean, db: boolean, dd: boolean, at: boolean) => {
  let p = dd && !at ? 2 / 6 : 3 / 6;
  if (!(db && !ab)) p = ab && !db ? p + 1 / 6 : p;
  return diff === -2 ? p ** 3 : diff === -1 ? p ** 2 : diff === 0 ? p : diff === 1 ? 1 - (1 - p) ** 2 : 1 - (1 - p) ** 3;
};
const cls = (a: number, d: number) => (a > 2 * d ? 2 : a > d ? 1 : a === d ? 0 : 2 * a >= d ? -1 : -2);
const second = (v: number[]) => { let a = -Infinity, b = -Infinity; for (const x of v) { if (x > a) { b = a; a = x; } else if (x > b) b = x; } return [a, b] as const; };
export function extra(x: Uint8Array): Record<string, number> {
  const g = x, o = (i: number, c: number) => x[G + i * S + c]!, t = (i: number, c: number) => x[G + N * S + i * S + c]!;
  const idx = [0, 1, 2, 3, 4, 5, 6, 7];
  const have = g[9]! > 0 ? 1 : 0, they = g[10]! > 0 ? 1 : 0, loose = g[11]! > 0 ? 1 : 0, bx = g[13]!, by = g[14]!;
  const W = g[15]!, tu = g[18]!, tt = g[19]!, far = W - 1;
  const ou = idx.map((i) => o(i, 0) > 0 && o(i, ACT) > 0), tp = idx.map((i) => t(i, 0) > 0 && t(i, ACT) > 0);
  const D = idx.map((i) => idx.map((j) => (ou[i] && tp[j] ? Math.max(Math.abs(o(i, AL) - t(j, AL)), Math.abs(o(i, AC) - t(j, AC))) : BIG)));
  type Get = (i: number, c: number) => number;
  const hits = (a: Get, au: boolean[], d: Get, dist: (i: number, j: number) => number, present: boolean[]) => {
    const now = idx.map(() => idx.map(() => 0)), blitz = idx.map(() => idx.map(() => 0));
    const nextTo = idx.map((j) => idx.filter((i) => dist(i, j) <= 1).length);
    for (const i of idx) for (const j of idx) {
      if (!au[i] || !(d(j, 0) > 0) || !present[j]) continue;
      const dd = dist(i, j), adj = dd <= 1;
      const diff = cls(a(i, ST) + nextTo[j]! - (adj ? 1 : 0), Math.max(d(j, ST), 1));
      const p = bc(diff, a(i, BLOCK) > 0, d(j, BLOCK) > 0, d(j, DODGE) > 0, a(i, TACKLE) > 0);
      const reach = dd - 1 <= a(i, MA), far1 = dd - 1 <= a(i, MA) + 2 && !reach;
      const leave = a(i, TZN) > 0 ? (adj ? 1 : Math.min(5 / 6, Math.max(1 / 6, (7 - a(i, AG)) / 6))) : 1;
      const go = adj ? 1 : reach ? leave : far1 ? leave * 0.7 : 0;
      now[i]![j] = adj ? p : 0; blitz[i]![j] = p * go;
    }
    return [now, blitz] as const;
  };
  const [tb, tz] = hits(t, tp, o, (i, j) => D[j]![i]!, ou);
  const [ob, oz] = hits(o, ou, t, (i, j) => D[i]![j]!, tp);
  const f: Record<string, number> = {};
  f["turnsUs"] = tu / 6; f["turnsThem"] = tt / 6;
  const hold = idx.map((i) => o(i, HOLD) > 0), th = idx.map((i) => t(i, HOLD) > 0);
  const sum = (fn: (i: number) => number) => idx.reduce((s, i) => s + fn(i), 0);
  const cx = (c: number) => sum((i) => (hold[i] ? o(i, c) : 0)), tcx = (c: number) => sum((i) => (th[i] ? t(i, c) : 0));
  const cma = cx(MA), cgoal = cx(AL);
  let need = Math.ceil(Math.max(0, cgoal - 2) / Math.max(1, cma)); need = cgoal === 0 ? 0 : Math.max(1, need);
  const clip = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
  f["ours_canmake"] = have * Number(need <= tu); f["ours_spare"] = need <= tu ? have * clip(tu - need, -2, 3) : 0; f["ours_need"] = have * Math.min(need, 6);
  f["ours_turns"] = (have * tu) / 6; f["ours_noturn"] = have * Number(tu === 0); f["ours_goalturn"] = (((have * cgoal) / 25) * tu) / 6;
  const onc = idx.map((i) => idx.reduce((s, j) => s + (hold[j] ? tz[i]![j]! : 0), 0)); const [h1, h2] = second(onc);
  f["ours_hit"] = have * h1; f["ours_hit2"] = have * h2; f["ours_reach"] = (have * onc.filter((v) => v > 0).length) / 4;
  f["ours_block"] = have * Math.max(...idx.map((i) => idx.reduce((s, j) => s + (hold[j] ? tb[i]![j]! : 0), 0)));
  f["ours_st"] = have * (cx(ST) - 3); f["ours_ag"] = have * (cx(AG) - 3); f["ours_dodge"] = have * cx(DODGE); f["ours_blk"] = have * cx(BLOCK); f["ours_sure"] = have * cx(SURE_HANDS); f["ours_ma"] = have * (cma - 6);
  const cheb = (a: Get, i: number) => Math.max(Math.abs(a(i, AL) - bx), Math.abs(a(i, AC) - by));
  const dc = idx.map((i) => (ou[i] && !hold[i] ? cheb(o, i) : BIG)), td = idx.map((i) => (tp[i] ? cheb(t, i) : BIG));
  const count = (fn: (i: number) => boolean) => idx.filter(fn).length;
  f["ours_near1"] = have * count((i) => dc[i]! <= 1); f["ours_near3"] = have * count((i) => dc[i]! <= 3);
  f["ours_front"] = have * count((i) => tp[i]! && t(i, AL) < bx && Math.abs(t(i, AC) - by) <= 3);
  const could = idx.map((i) => ou[i]! && !hold[i] && o(i, AL) <= o(i, MA) + 1 && o(i, NO_BALL) === 0);
  f["ours_deep"] = have * Math.min(2, could.filter(Boolean).length); f["ours_deepopen"] = have * Math.min(2, count((i) => could[i]! && o(i, TZN) === 0));
  const tma = tcx(MA), tgoal = they ? far - tcx(AL) : 0; const tneed = tgoal <= 0 ? 0 : Math.max(1, Math.ceil(Math.max(0, tgoal - 2) / Math.max(1, tma)));
  f["theirs_canmake"] = they * Number(tneed <= tt); f["theirs_one"] = they * Number(tgoal <= tma); f["theirs_two"] = they * Number(tgoal <= tma + 2 && tgoal > tma); f["theirs_spare"] = tneed <= tt ? they * clip(tt - tneed, -2, 3) : 0; f["theirs_turns"] = (they * tt) / 6; f["theirs_need"] = they * Math.min(tneed, 6);
  const onh = idx.map((i) => idx.reduce((s, j) => s + (th[j] ? oz[i]![j]! : 0), 0)); const [t1, t2] = second(onh);
  f["theirs_hit"] = they * t1; f["theirs_hit2"] = they * t2; f["theirs_reach"] = (they * onh.filter((v) => v > 0).length) / 4;
  f["theirs_goalside"] = they * count((i) => o(i, AL) > bx && ou[i]!); f["theirs_wall"] = they * count((i) => o(i, AL) > bx && ou[i]! && Math.abs(o(i, AC) - by) <= 2);
  const ourBall = idx.map((i) => (ou[i] ? cheb(o, i) : BIG)), close = count((i) => ourBall[i]! <= 1); f["theirs_tz"] = they * close; f["theirs_tzopen"] = they * Number(close === 0);
  f["theirs_deep"] = they * Math.min(2, count((i) => tp[i]! && !th[i] && far - t(i, AL) <= t(i, MA) + 1 && t(i, NO_BALL) === 0));
  const od = idx.map((i) => (ou[i] && o(i, NO_BALL) === 0 ? cheb(o, i) : BIG)), tdn = idx.map((i) => (tp[i] && t(i, NO_BALL) === 0 ? td[i]! : BIG));
  f["loose_their_get"] = loose * Math.min(3, count((i) => tdn[i]! <= t(i, MA))); f["loose_can"] = loose * Number(idx.some((i) => tdn[i]! <= t(i, MA))); f["loose_score"] = loose * Number(idx.some((i) => tdn[i]! + (far - bx) <= t(i, MA) + 2)); f["loose_ourscore"] = loose * Number(idx.some((i) => od[i]! + bx <= o(i, MA) + 2)) * Number(tu > 0);
  f["loose_ourtz"] = loose * Math.min(3, count((i) => od[i]! <= 1)); f["loose_theirtz"] = loose * Math.min(3, count((i) => tdn[i]! <= 1)); f["loose_goal"] = loose * (bx / 25 - 0.5); f["loose_turns"] = (loose * tu) / 6; f["loose_near"] = (loose * clip(Math.min(...tdn) - Math.min(...od), -6, 6)) / 6;
  const worth = (a: Get, i: number) => { let k = 0; for (let c = 21; c < S; c++) k += a(i, c); return (a(i, ST) + a(i, MA) / 2 + a(i, AV) / 4 + k / 2) / 8; };
  const wo = idx.map((i) => worth(o, i)), wt = idx.map((i) => worth(t, i));
  const hb = idx.map((j) => Math.max(...idx.map((i) => tb[i]![j]!)));
  f["hits_on_us"] = sum((j) => hb[j]!); f["hits_worth"] = sum((j) => hb[j]! * wo[j]!); f["hits_us_next"] = sum((j) => Math.max(...idx.map((i) => ob[i]![j]!))); f["blitz_on_us"] = Math.max(...idx.map((j) => Math.max(...idx.map((i) => tz[i]![j]!)) * wo[j]!));
  f["stunned_us"] = count((i) => o(i, STU) > 0); f["prone_us"] = count((i) => o(i, PRO) > 0); f["stunned_them"] = count((i) => t(i, STU) > 0); f["prone_them"] = count((i) => t(i, PRO) > 0);
  f["worth_us"] = sum((i) => (ou[i] ? wo[i]! : 0)); f["worth_them"] = sum((i) => (tp[i] ? wt[i]! : 0));
  f["marked_us"] = count((i) => o(i, TZN) > 0 && ou[i]!); f["marked_them"] = count((i) => t(i, TZN) > 0 && tp[i]!);
  f["ahead_us"] = count((i) => o(i, AL) < W / 2 && ou[i]!); f["back_us"] = count((i) => o(i, AL) >= W * 0.7 && ou[i]!);
  f["ballpos"] = have || they || loose ? bx / 25 : 0;
  return f;
}
export interface Judge { names: string[]; weights: number[]; bias: number }
export function judgeWith(judge: Judge) {
  const w = new Map(judge.names.map((n, i) => [n, judge.weights[i]!]));
  const score = (board: Board, receiver: "us" | "them" | null) => {
    const state = board.gs.getState();
    if (state.phase === GamePhase.GAME_OVER) return board.lead;
    const f = features(board), over = f.driveOver > 0;
    let v = judge.bias + (w.get("leadNow") ?? 0) * board.lead + (w.get("restart") ?? 0) * (receiver === "us" ? 1 : receiver === "them" ? -1 : 0);
    for (const n of FEATURES) v += (w.get(n) ?? 0) * f[n];
    if (!over) { const e = extra(encodeBoard(board)); for (const n in e) v += (w.get(n) ?? 0) * e[n]!; }
    return v;
  };
  return { handOver: (b: Board) => score(b, null), driveOver: (b: Board, r: "us" | "them" | null) => score(b, r) };
}

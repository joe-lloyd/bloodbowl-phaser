(() => {
  const real = { now: performance.now.bind(performance), date: Date.now.bind(Date), raf: requestAnimationFrame.bind(window), st: setTimeout.bind(window) };
  const C = window.__clock = { on: false, t: 0, shift: 0, id: 1, raf: new Map(), timers: new Map(), audioBase: 0, onAt: 0 };
  const now = () => (C.on ? C.t : real.now());
  performance.now = now;
  const D0 = Date; const wall = () => (C.on ? C.d0 + C.t - C.onAt : real.date());
  window.Date = class extends D0 { constructor(...a) { if (a.length) super(...a); else super(wall()); } static now() { return wall(); } };
  window.requestAnimationFrame = (cb) => { const id = C.id++; C.raf.set(id, cb); return id; };
  window.cancelAnimationFrame = (id) => { C.raf.delete(id); };
  const runRaf = (t) => { const all = [...C.raf]; for (const [id, cb] of all) { if (!C.raf.delete(id)) continue; try { cb(t); } catch (e) { console.error(e); } } };
  const pump = (t) => { if (!C.on) runRaf(t); real.raf(pump); }; real.raf(pump);
  const fire = (id) => { const x = C.timers.get(id); if (!x) return; if (x.every === undefined) C.timers.delete(id); else x.due += Math.max(1, x.every); try { x.cb(...x.args); } catch (e) { console.error(e); } if (!C.on && x.every !== undefined && C.timers.has(id)) real.st(() => { if (!C.on) fire(id); }, x.every); };
  const add = (cb, ms, args, every) => { const id = C.id++, d = Math.max(0, Number(ms) || 0); if (typeof cb !== "function") return id; C.timers.set(id, { cb, args, due: now() + d, every: every ? d : undefined }); if (!C.on) real.st(() => { if (!C.on) fire(id); }, d); return id; };
  window.setTimeout = (cb, ms, ...args) => add(cb, ms, args, false);
  window.setInterval = (cb, ms, ...args) => add(cb, ms, args, true);
  window.clearTimeout = window.clearInterval = (id) => { C.timers.delete(id); };
  C.start = () => { const at = real.now(); C.d0 = real.date(); C.audioBase += (at - (C.audioFrom ?? at)) / 1000; const jump = 1_000_000 - at; C.t = 1_000_000; C.onAt = C.t; for (const x of C.timers.values()) x.due += jump; C.on = true; };
  const seen = new WeakMap();
  const freeze = () => { for (const a of document.getAnimations()) if (!seen.has(a) && a.playState !== "finished") { a.pause(); try { a.currentTime = 0; } catch {} seen.set(a, 0); } };
  const stepAnims = (dt) => { for (const a of document.getAnimations()) { if (!seen.has(a)) continue; const end = a.effect?.getComputedTiming().endTime ?? 0, at = seen.get(a) + dt * (a.playbackRate || 1); seen.set(a, at); if (at >= end) { try { a.finish(); } catch {} } else a.currentTime = at; } };
  const flush = () => new Promise((r) => real.raf(() => real.raf(r)));
  C.tick = async (dt = 1000 / 60) => {
    C.t += dt;
    for (let g = 0; g < 200; g++) {
      let best = null; for (const [id, x] of C.timers) if (x.due <= C.t && (!best || x.due < best[1].due)) best = [id, x];
      if (!best) break; fire(best[0]); await Promise.resolve();
    }
    stepAnims(dt); runRaf(C.t); await new Promise((r) => real.st(r, 0)); await flush(); freeze();
  };
  C.fast = async (n) => { for (let i = 0; i < n; i++) await C.tick(); };

  // Sound: every node goes into an offline context whose clock is the film clock, rendered at the end of the take.
  const Off = window.OfflineAudioContext; C.ctx = [];
  const Fake = function () {
    const c = new Off(2, 48000 * 300, 48000); C.audioFrom ??= real.now();
    Object.defineProperty(c, "currentTime", { get: () => C.audioBase + (C.on ? (C.t - C.onAt) / 1000 : (real.now() - C.audioFrom) / 1000) });
    Object.defineProperty(c, "state", { get: () => "running" });
    c.resume = c.suspend = c.close = () => Promise.resolve(); C.ctx.push(c); return c;
  };
  window.AudioContext = window.webkitAudioContext = Fake;
  for (const key of ["start", "stop"]) for (const P of [AudioScheduledSourceNode.prototype, AudioBufferSourceNode.prototype]) {
    const own = Object.getOwnPropertyDescriptor(P, key); if (!own) continue; const f = own.value;
    P[key] = function (when, ...rest) { const t = this.context.currentTime; return f.call(this, Math.max(when ?? t, t), ...rest); };
  }
  C.render = async (from, seconds) => {
    const L = new Float32Array(Math.ceil(seconds * 48000)), R = new Float32Array(L.length), a = Math.round(from * 48000);
    for (const c of C.ctx) { const b = await c.startRendering(); const l = b.getChannelData(0), r = b.getChannelData(1); for (let i = 0; i < L.length; i++) { L[i] += l[a + i] ?? 0; R[i] += r[a + i] ?? 0; } }
    const pcm = new Int16Array(L.length * 2); let peak = 0;
    for (let i = 0; i < L.length; i++) { peak = Math.max(peak, Math.abs(L[i]), Math.abs(R[i])); pcm[2 * i] = Math.max(-1, Math.min(1, L[i])) * 32767; pcm[2 * i + 1] = Math.max(-1, Math.min(1, R[i])) * 32767; }
    const bytes = new Uint8Array(pcm.buffer); let text = ""; for (let i = 0; i < bytes.length; i += 32768) text += String.fromCharCode(...bytes.subarray(i, i + 32768));
    return { peak, pcm: btoa(text) };
  };
  C.audioNow = () => C.audioBase + (C.t - C.onAt) / 1000;

  // Camera and staging helpers.
  const F = window.__filmer = { keys: [], t: 0, o: 0, log: [], seenEvents: 0, trail: null, hits: [], air: 0, kick: 1, delay: 0.1 };
  F.scene = () => window.game.scene.getScenes(false).find((s) => s.playerSprites && (s.sys.isActive() || s.sys.isPaused()));
  F.pid = (ref) => { const [side, i] = ref.split(":"); const s = F.scene(); const team = s.seatedTeams?.[Number(side.slice(4)) - 1] ?? s[side]; return team.players[Number(i)].id; };
  F.sprite = (ref) => F.scene().playerSprites.get(F.pid(ref));
  F.world = (x, y) => { const p = F.scene().getPitch?.() ?? F.scene().pitch; const o = p.getPixelPosition(0, 0), a = p.getPixelPosition(1, 0), b = p.getPixelPosition(0, 1); return { x: o.x + x * (a.x - o.x) + y * (b.x - o.x), y: o.y + x * (a.y - o.y) + y * (b.y - o.y), tile: a.x - o.x + (o.x - b.x) }; };
  const eases = { io: (u) => u * u * (3 - 2 * u), l: (u) => u, o: (u) => 1 - (1 - u) ** 3, i: (u) => u ** 3, x: (u) => (u < 1 ? 0 : 1) };
  const spot = (k) => { let p; if (k.ref === "ball") { const b = F.scene().ballSprite, on = b?.boundTo ?? b; p = on ? { x: on.x, y: on.y } : F.world(9, 5); } else if (k.ref) { const s = F.sprite(k.ref); p = { x: s.x, y: s.y }; } else p = F.world(k.at[0], k.at[1]); return { x: p.x + (k.dx ?? 0), y: p.y + (k.dy ?? 0) }; };
  F.aim = () => {
    const ks = F.keys; if (!ks.length) return;
    let i = 0; while (i < ks.length - 1 && ks[i + 1].t <= F.o) i++;
    const a = ks[i], b = ks[i + 1] ?? a, u = b === a ? 0 : eases[b.e ?? "io"](Math.min(1, Math.max(0, (F.o - a.t) / (b.t - a.t))));
    const p = spot(a), q = spot(b), want = { x: p.x + (q.x - p.x) * u, y: p.y + (q.y - p.y) * u, w: Math.exp(Math.log(a.w) + (Math.log(b.w) - Math.log(a.w)) * u), low: (a.low ?? 0.08) + ((b.low ?? 0.08) - (a.low ?? 0.08)) * u };
    const soft = b.soft ?? a.soft ?? 0;
    if (soft && F.trail) { const g = 1 - Math.exp(-(1 / 60) / soft); want.x = F.trail.x + (want.x - F.trail.x) * g; want.y = F.trail.y + (want.y - F.trail.y) * g; }
    F.trail = want; F.place(); };
  F.place = () => { const want = F.force ?? F.trail; if (!want) return; const cam = F.scene().cameras.main; let punch = 1, sx = 0, sy = 0;
    if (!F.force) for (const h of F.hits) { const d = F.o - h.t; if (d < 0 || d > 1.2) continue; punch -= h.a * 0.09 * Math.exp(-d * 4.5) * Math.min(1, d / 0.05); const q = h.a * 0.1 * Math.exp(-d * 8); sx += q * Math.sin(d * 73); sy += q * Math.sin(d * 91 + 1); }
    const tile = F.world(0, 0).tile, z = cam.width / (want.w * punch * tile);
    cam.useBounds = false; cam.roundPixels = false; cam.setZoom(z); cam.centerOn(want.x + sx * tile, want.y + sy * tile + (F.force ? 0 : (want.low ?? 0.08)) * cam.height / z);
  };
  F.takeCamera = () => {
    for (const k of ["team1", "team2"]) if (F.scene()[k]) F.scene()[k].apothecary = false;
    const s = F.scene(), cc = s.cameraController, cam = s.cameras.main;
    for (const k of ["glide", "snap", "follow", "intro", "overview", "focus", "focusSquare", "focusSquares", "fitSquares", "fitPoints", "handoff", "keepInView", "refreshFraming", "trackPoints", "nudge", "publishState", "followInClearArea"]) cc[k] = () => {};
    cam.panEffect.reset(); cam.zoomEffect.reset(); cam.stopFollow(); s.events.on("postupdate", () => F.place());
    [...s.playerSprites.values()].forEach((sp, i) => { sp.phase = ((i * 7919) % 30) * (1000 / 30); });
  };
  F.screen = (x, y) => { const cam = F.scene().cameras.main, w = F.world(x, y), c = document.querySelector("#game-container canvas"), b = c.getBoundingClientRect(); const v = cam.worldView; const cx = cam.scrollX + cam.width / 2, cy = cam.scrollY + cam.height / 2; return { x: b.left + ((w.x - cx) * cam.zoom + cam.width / 2) * (b.width / cam.width), y: b.top + ((w.y - cy) * cam.zoom + cam.height / 2) * (b.height / cam.height), v: v.width }; };
  F.clean = (on) => { document.body.classList.toggle("clean", on); const p = F.scene().getPitch(); for (const k of ["highlightHoverSquare", "drawTackleZones", "drawSprintRisks", "drawDodgeRisks", "drawRangeOverlay", "drawJumpTargets", "drawMovementPath", "drawPassZones", "drawPassLine", "drawInterceptZone", "drawInterceptionRolls"]) { if (on) p[k] = () => {}; else delete p[k]; } if (on) { p.clearHighlights(); p.clearPath(); p.clearHover(); p.clearPassVisualization(); } };
  F.look = (a) => { if (!a) { F.force = null; return; } const p = typeof a === "string" ? F.where(a) : { x: a[0], y: a[1] }; const w = F.world(p.x, p.y); F.force = { x: w.x, y: w.y, w: 12 }; };
  F.where = (ref) => { const id = F.pid(ref), s = F.scene(); return (s.seatedTeams ?? [s.team1, s.team2]).flatMap((t) => t.players).find((p) => p.id === id).gridPosition; };
  F.dice = (d6, d8 = []) => { const g = F.scene().gameService, rng = (g.getDiceController?.() ?? g.diceController).rng; F.queue = [...d6]; F.queue8 = [...d8]; if (!rng.__film) { rng.__film = true; const orig = rng.rollMultipleDice.bind(rng); rng.rollMultipleDice = (n, sides) => { const out = Array.from({ length: n }, () => (sides === 8 ? F.queue8.shift() : F.queue.shift()) ?? orig(1, sides)[0]); F.log.push([+F.t.toFixed(3), "@" + F.o.toFixed(2), "DICE d" + sides + " " + out.join(",")]); return out; }; } };
  F.note = () => { if (!window.__bbTestBridge || F.plain) return; const all = window.__bbTestBridge.events(F.seenEvents); F.seenEvents += all.length; for (const e of all) { F.log.push([+F.t.toFixed(3), "@" + F.o.toFixed(2), e.name, JSON.stringify(e.data ?? null)?.slice(0, 160)]); if (e.name === "ui:diceInAir") F.air = e.data.count; if (e.name === "playerKnockedDown" && F.kick) F.hits.push({ t: F.o + F.delay, a: F.kick }); } };
  F.step = async (dt, rate = 1) => { F.t += dt / 1000; F.o += (dt / 1000) * rate; F.aim(); await C.tick(dt); F.note(); F.held = F.air > 0 || (F.rushPause && !!F.scene()?.sys.isPaused()); };
})();

// Load this module on the team selection page, before the match creates its host.
// Timings include synchronous listeners. React may render after a listener returns.
const samples = new Map();
const frames = [];
let frameTime = 0;
let frame;
let started;

function record(name, ms, text) {
  let row = samples.get(name);
  if (!row) {
    row = { times: [], characters: 0, empty: 0, largest: 0 };
    samples.set(name, row);
  }
  row.times.push(ms);
  const length = typeof text === "string" ? text.length : 0;
  row.characters += length;
  if (!length) row.empty++;
  row.largest = Math.max(row.largest, length);
}

function finishFrame() {
  frames.push(frameTime);
  frameTime = 0;
  frame = undefined;
}

function listen(prototype, name) {
  const register = prototype[name];
  prototype[name] = function (callback) {
    started ??= performance.now();
    return register.call(this, (...args) => {
      const before = performance.now();
      const value = callback(...args);
      const ms = performance.now() - before;
      frameTime += ms;
      frame ??= requestAnimationFrame(finishFrame);
      const event = name === "onEvent";
      record(name, ms, event ? args[1] : args[0]);
      if (event && args.length === 3) record("attachedUpdates", 0, args[2]);
      return value;
    });
  };
}

function measure(prototype, name) {
  const original = prototype[name];
  prototype[name] = function (...args) {
    const before = performance.now();
    const value = original.apply(this, args);
    const text = name === "send" || name === "execute" ? args.at(-1) : value;
    record(name, performance.now() - before, text);
    return value;
  };
}

function distribution(times) {
  const sorted = times.toSorted((a, b) => a - b);
  const percentile = (q) => Number((sorted[Math.ceil(sorted.length * q) - 1] ?? 0).toFixed(3));
  return {
    calls: sorted.length,
    totalMs: Number(sorted.reduce((sum, n) => sum + n, 0).toFixed(2)),
    medianMs: percentile(0.5),
    p95Ms: percentile(0.95),
    p99Ms: percentile(0.99),
    maxMs: percentile(1),
  };
}

export function report() {
  const calls = {};
  for (const [name, { times, ...payload }] of samples) {
    calls[name] = { ...distribution(times), ...payload };
  }
  return {
    elapsedMs: started === undefined ? 0 : Math.round(performance.now() - started),
    callbacksPerActiveFrame: distribution(frames),
    calls,
  };
}

const { Host } = await import(/* @vite-ignore */ new URL("/rust/web.js", location.href).href);
for (const name of ["onEvent", "onRest", "onDeed"]) listen(Host.prototype, name);
for (const name of ["changes", "save", "send", "execute", "legalActions", "checksum", "onlineState"]) {
  measure(Host.prototype, name);
}

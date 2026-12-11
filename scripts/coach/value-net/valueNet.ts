import { type Board } from "../../../src/simulation/ai/board";
import { FEATURES, evaluate, features } from "../../../src/simulation/ai/evaluate";
import {
  GLOBAL_SIZE,
  SLOTS_PER_TEAM,
  SLOT_SIZE,
  encodeBoard,
  encodedGameType,
} from "./valueEncoding";
import { VALUE_NET } from "./valueNetWeights";

interface Dense {
  data: Float64Array;
  inputs: number;
  outputs: number;
  at: number;
}

interface Network {
  ours: readonly [Dense, Dense];
  theirs: readonly [Dense, Dense];
  head: readonly [Dense, Dense, Dense];
}

function decode(base64: string): Float64Array {
  const text = atob(base64);
  const view = new DataView(new ArrayBuffer(text.length));
  for (let i = 0; i < text.length; i++) view.setUint8(i, text.codePointAt(i) ?? 0);
  const out = new Float64Array(text.length / 4);
  for (let i = 0; i < out.length; i++) out[i] = view.getFloat32(i * 4, true);
  return out;
}

function layers(data: Float64Array, sizes: readonly (readonly [number, number])[], start: number): { dense: Dense[]; end: number } {
  const dense: Dense[] = [];
  let at = start;
  for (const [inputs, outputs] of sizes) {
    dense.push({ data, inputs, outputs, at });
    at += inputs * outputs + outputs;
  }
  return { dense, end: at };
}

const NET_FEATURES = FEATURES.slice(0, FEATURES.indexOf("oursAtEnd"));
const HEAD_EXTRA = NET_FEATURES.length + 1;

function build(): Network {
  const data = decode(VALUE_NET.data);
  const h = VALUE_NET.slotWidth;
  const k = VALUE_NET.headWidth;
  const slot = [[SLOT_SIZE, h], [h, h]] as const;
  const ours = layers(data, slot, 0);
  const theirs = layers(data, slot, ours.end);
  const head = layers(data, [[4 * h + GLOBAL_SIZE + HEAD_EXTRA, k], [k, k], [k, 1]], theirs.end);
  const [o1, o2] = ours.dense;
  const [t1, t2] = theirs.dense;
  const [a, b, c] = head.dense;
  if (!o1 || !o2 || !t1 || !t2 || !a || !b || !c || head.end !== data.length)
    throw new RangeError(`Value network holds ${String(data.length)} numbers, expected ${String(head.end)}`);
  return { ours: [o1, o2], theirs: [t1, t2], head: [a, b, c] };
}

function dense(layer: Dense, input: Float64Array, relu: boolean): Float64Array {
  const { data } = layer;
  const out = new Float64Array(layer.outputs);
  const bias = layer.at + layer.inputs * layer.outputs;
  for (let o = 0; o < layer.outputs; o++) {
    let sum = data[bias + o] ?? 0;
    const row = layer.at + o * layer.inputs;
    for (let i = 0; i < layer.inputs; i++) sum += (data[row + i] ?? 0) * (input[i] ?? 0);
    out[o] = relu ? Math.max(0, sum) : sum;
  }
  return out;
}

function pool(team: readonly [Dense, Dense], slots: Uint8Array): Float64Array {
  const width = team[1].outputs;
  const pooled = new Float64Array(2 * width);
  for (let s = 0; s < SLOTS_PER_TEAM; s++) {
    const input = Float64Array.from(slots.subarray(s * SLOT_SIZE, (s + 1) * SLOT_SIZE));
    if (input[0] !== 1) continue;
    const hidden = dense(team[1], dense(team[0], input, true), true);
    for (let i = 0; i < width; i++) {
      pooled[i] = (pooled[i] ?? 0) + (hidden[i] ?? 0);
      pooled[width + i] = Math.max(pooled[width + i] ?? 0, hidden[i] ?? 0);
    }
  }
  return pooled;
}

const NETWORK = build();

interface ValueInput {
  bytes: Uint8Array;
  features: readonly number[];
  base: number;
}

function valueOfEncoded({ bytes, features: f, base }: ValueInput): number {
  const teamBytes = SLOTS_PER_TEAM * SLOT_SIZE;
  const input = Float64Array.from([
    ...pool(NETWORK.ours, bytes.subarray(GLOBAL_SIZE, GLOBAL_SIZE + teamBytes)),
    ...pool(NETWORK.theirs, bytes.subarray(GLOBAL_SIZE + teamBytes)),
    ...bytes.subarray(0, GLOBAL_SIZE),
    ...f,
    base,
  ]);
  const [a, b, c] = NETWORK.head;
  const hidden = dense(b, dense(a, input, true), true);
  return base + (dense(c, hidden, false)[0] ?? 0);
}

export function valueNetScore(board: Board): number | null {
  const type = encodedGameType(board);
  if (!type || !VALUE_NET.gameTypes.includes(type) || board.rivals.length !== 1)
    return null;
  const f = features(board);
  return valueOfEncoded({
    bytes: encodeBoard(board),
    features: NET_FEATURES.map((n) => f[n]),
    base: evaluate(board),
  });
}

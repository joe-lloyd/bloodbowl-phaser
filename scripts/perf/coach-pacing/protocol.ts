import { z } from "zod";

const timed = <Kind extends string, Shape extends z.ZodRawShape>(kind: Kind, shape: Shape) =>
  z.object({ kind: z.literal(kind), t: z.number(), ...shape });

const pacingEventSchema = z.discriminatedUnion("kind", [
  timed("post", { id: z.number(), search: z.number(), deadlineAt: z.number().nullable() }),
  timed("reply", { id: z.number(), scored: z.number(), skipped: z.number() }),
  timed("command", { id: z.number(), type: z.string(), computer: z.boolean(), turn: z.string() }),
  timed("resolved", { id: z.number() }),
  timed("settled", { id: z.number() }),
  timed("request", {}),
  timed("choice", { computer: z.boolean(), label: z.string() }),
  timed("ready", {}),
]);

export type PacingEvent = z.infer<typeof pacingEventSchema>;

export const pacingEvents = z.array(pacingEventSchema);

interface Probe {
  cores: number;
  seed: number;
  computer: string;
}

export const probeScript = ({ cores, seed, computer }: Probe): string => `(() => {
  const events = [];
  Object.defineProperty(globalThis, "__pacing", { value: { events, computer: ${JSON.stringify(computer)} } });
  Object.defineProperty(Navigator.prototype, "hardwareConcurrency", { get: () => ${String(cores)} });
  let state = ${String(seed)} >>> 0;
  Math.random = () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const Native = globalThis.Worker;
  globalThis.Worker = class extends Native {
    constructor(...args) {
      super(...args);
      this.addEventListener("message", ({ data }) => {
        if (typeof data?.choice === "string") {
          const choice = JSON.parse(data.choice);
          events.push({ kind: "choice", t: Date.now(), computer: true, label: choice.label });
          const host = globalThis.__rustMatch?.host;
          if (host) void host.settled(false).then(() => events.push({ kind: "ready", t: Date.now() }));
        }
        if (!data || !Array.isArray(data.scores)) return;
        const skipped = data.scores.filter((score) => score === null).length;
        events.push({ kind: "reply", t: Date.now(), id: data.id, scored: data.scores.length - skipped, skipped });
      });
    }
    postMessage(message, ...rest) {
      if (message?.kind === "choose") events.push({ kind: "request", t: Date.now() });
      if (message && typeof message.search === "number")
        events.push({ kind: "post", t: Date.now(), id: message.id, search: message.search, deadlineAt: message.deadlineAt ?? null });
      return super.postMessage(message, ...rest);
    }
  };
})();`;

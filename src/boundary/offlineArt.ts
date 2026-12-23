import { z } from "zod";
import { parseJson } from "./json";

const ROSTERS_KEY = "bloodbowl_offline_rosters";
const COPY_KEY = "bloodbowl_offline_copy";
export const CORE_FILES = "core";
const STALL_MS = 30_000;

const progressMessage = z.object({
  type: z.literal("progress"),
  id: z.number(),
  done: z.number(),
  total: z.number(),
});
const keptMessage = z.object({
  type: z.literal("kept"),
  id: z.number(),
  ready: z.array(z.string()),
  bytes: z.record(z.string(), z.number()),
  online: z.boolean(),
  savedBuild: z.string().nullish(),
});
const workerMessage = z.discriminatedUnion("type", [progressMessage, keptMessage]);

const rosterList = z.array(z.string()).catch([]);

interface Progress {
  readonly done: number;
  readonly total: number;
}

export interface OfflineArt {
  readonly worker: boolean;
  readonly ready: ReadonlySet<string>;
  readonly bytes: Readonly<Record<string, number>>;
  readonly progress: Progress | null;
  readonly rosters: readonly string[];
  readonly copyAsked: boolean;
  readonly reachable: boolean;
  readonly savedBuild: string | null;
  readonly checking: boolean;
}

export interface Wanted {
  readonly models: readonly string[];
  readonly everything: boolean;
}

const store: {
  state: OfflineArt;
  wanted: Wanted;
  sent: string;
  latestId: number;
  stallTimer: ReturnType<typeof setTimeout> | undefined;
} = {
  state: {
    worker: false,
    ready: new Set(),
    bytes: {},
    progress: null,
    rosters: readRosters(),
    copyAsked: readCopyAsked(),
    reachable: true,
    savedBuild: null,
    checking: false,
  },
  wanted: { models: [], everything: false },
  sent: "",
  latestId: 0,
  stallTimer: undefined,
};
const listeners = new Set<() => void>();

function readRosters(): string[] {
  try {
    const text = localStorage.getItem(ROSTERS_KEY);
    return text ? parseJson(text, rosterList) : [];
  } catch {
    return [];
  }
}

function readCopyAsked(): boolean {
  try {
    return localStorage.getItem(COPY_KEY) !== null;
  } catch {
    return false;
  }
}

export function askForOfflineCopy(): void {
  try {
    localStorage.setItem(COPY_KEY, "asked");
  } catch {
    return;
  }
  update({ copyAsked: true });
}

function update(next: Partial<OfflineArt>): void {
  store.state = { ...store.state, ...next };
  listeners.forEach((listener) => {
    listener();
  });
}

export function offlineArt(): OfflineArt {
  return store.state;
}

export function subscribeOfflineArt(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function keepRosters(rosters: readonly string[]): void {
  const next = [...new Set([...store.state.rosters, ...rosters])];
  if (next.length === store.state.rosters.length) return;
  try {
    localStorage.setItem(ROSTERS_KEY, JSON.stringify(next));
  } catch {
    return;
  }
  update({ rosters: next });
}

export function wantOffline({ models, everything }: Wanted): void {
  store.wanted = { models: [...new Set(models)].sort((a, b) => a.localeCompare(b)), everything };
  if (JSON.stringify(store.wanted) !== store.sent) send();
}

export function checkForUpdates(): void {
  send();
  void navigator.serviceWorker.ready.then((registration) =>
    registration.update().catch(() => undefined)
  );
}

function send(): void {
  if (!store.state.worker) return;
  store.sent = JSON.stringify(store.wanted);
  store.latestId += 1;
  const runningBuild = document.documentElement.dataset["build"];
  const message = { type: "keep", id: store.latestId, ...store.wanted, runningBuild };
  update({ checking: true, progress: null });
  watchForStall();
  void navigator.serviceWorker.ready.then((registration) => {
    registration.active?.postMessage(message);
  });
}

function watchForStall(): void {
  clearTimeout(store.stallTimer);
  store.stallTimer = setTimeout(send, STALL_MS);
}

function onWorkerMessage(event: MessageEvent): void {
  const parsed = workerMessage.safeParse(event.data);
  if (!parsed.success || parsed.data.id !== store.latestId) return;
  const message = parsed.data;
  if (message.type === "progress") {
    watchForStall();
    update({ progress: { done: message.done, total: message.total } });
    return;
  }
  clearTimeout(store.stallTimer);
  update({
    ready: new Set(message.ready),
    bytes: message.bytes,
    progress: null,
    reachable: message.online,
    savedBuild: message.savedBuild ?? null,
    checking: false,
  });
}

export function startOfflineArt(): void {
  navigator.serviceWorker.addEventListener("message", onWorkerMessage);
  if (navigator.serviceWorker.controller)
    navigator.serviceWorker.addEventListener("controllerchange", send);
  addEventListener("online", send);
  addEventListener("offline", send);
  update({ worker: true });
  send();
}

import { reason, type Say } from "./log";

const RESEND_MS = 10_000;

export type Send = (key: string, write: () => Promise<unknown>) => void;

export function sender({ say, label }: { say: Say; label: string }): Send {
  const sent = new Map<string, number>();
  return (key, write) => {
    const at = sent.get(key);
    if (at !== undefined && Date.now() - at < RESEND_MS) return;
    sent.set(key, Date.now());
    write().catch((error: unknown) => {
      say(`${label}: ${key} failed: ${reason(error)}`);
    });
  };
}

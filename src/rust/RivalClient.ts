import { readRivalChoice, type RivalChoice } from "../boundary/rustHost";
import { type RivalRequest, rivalReplySchema } from "./rivalMessages";
import type { Opening } from "./RustMatch";

export type RivalAnswer = RivalChoice | "lost" | null;

export class RivalClient {
  private readonly worker = new Worker(new URL("rivalWorker.ts", import.meta.url), {
    type: "module",
  });
  private readonly waiting = new Map<number, (answer: RivalAnswer) => void>();
  private asked = 0;

  constructor(options: { opening: Opening; level: string; seed: number }) {
    const { opening, level, seed } = options;
    this.worker.addEventListener("message", this.hear);
    this.worker.addEventListener("error", this.fail);
    this.post({ kind: "open", opening: opening.kind, text: opening.text, level, seed });
  }

  readonly follow = (deed: string): void => {
    this.post({ kind: "deed", deed });
  };

  resync(state: string): void {
    this.post({ kind: "resync", state });
  }

  accepted(): void {
    this.post({ kind: "accepted" });
  }

  choose(checksum: string): Promise<RivalAnswer> {
    const id = (this.asked += 1);
    return new Promise((resolve) => {
      this.waiting.set(id, resolve);
      this.post({ kind: "choose", id, checksum });
    });
  }

  close(): void {
    this.settleAll();
    this.worker.terminate();
  }

  private post(request: RivalRequest): void {
    this.worker.postMessage(request);
  }

  private settleAll(): void {
    for (const settle of this.waiting.values()) settle(null);
    this.waiting.clear();
  }

  private readonly fail = (event: ErrorEvent): void => {
    console.error("[Rival] the worker stopped:", event.message);
    this.settleAll();
  };

  private readonly hear = ({ data }: MessageEvent): void => {
    const { id, lost, choice } = rivalReplySchema.parse(data);
    const settle = this.waiting.get(id);
    this.waiting.delete(id);
    if (lost) settle?.("lost");
    else settle?.(choice === undefined ? null : readRivalChoice(choice));
  };
}

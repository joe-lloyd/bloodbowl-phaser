import type { GameFork } from "../../headless/HeadlessGame";
import {
  type PlayoutScore,
  handOverCut,
  pastDeadline,
  scorePlayout,
} from "./search";
import { type Weights } from "./weights";
import type { Activation } from "./activations";
import { type PlayoutMemo, createPlayoutMemo } from "./playoutMemo";

interface PlayoutJob {
  index: number;
  seed: number;
  plan?: Activation | undefined;
}

export interface SearchRequest {
  id: number;

  search: number;

  root: GameFork;

  us: string;
  jobs: PlayoutJob[];

  deadlineAt?: number;
  weights?: Weights;
  cutAtHandOver?: boolean;
}

export interface SearchReply {
  id: number;

  scores: (PlayoutScore | null)[];
}

console.log = () => undefined;
console.info = () => undefined;
console.debug = () => undefined;

const current = { search: 0, memo: createPlayoutMemo() };

addEventListener("message", ({ data }: MessageEvent<SearchRequest>) => {
  void answer(data);
});

function memoFor(search: number): PlayoutMemo {
  if (current.search !== search) {
    current.search = search;
    current.memo = createPlayoutMemo();
  }
  return current.memo;
}

async function answer(data: SearchRequest): Promise<void> {
  const memo = memoFor(data.search);
  const scores: (PlayoutScore | null)[] = [];
  for (const { index, seed, plan } of data.jobs) {
    if (pastDeadline(data.deadlineAt)) {
      scores.push(null);
      continue;
    }
    try {
      scores.push(
        await scorePlayout({
          root: data.root,
          us: data.us,
          index: index,
          seed: seed,
          w: data.weights,
          openingPlan: plan,
          memo,
          deadlineAt: data.deadlineAt,
          handOver: handOverCut(data.cutAtHandOver),
        })
      );
    } catch (error) {
      console.warn("[Search worker] playout failed:", error);
      scores.push(null);
    }
  }
  postMessage({ id: data.id, scores } satisfies SearchReply);
}

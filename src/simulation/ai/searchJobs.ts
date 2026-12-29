import type { GameFork } from "../../headless/HeadlessGame";
import type { HeadlessCommand } from "../../headless/protocol";
import { type SearchBudget, hardCut, pastDeadline, scorePlayout, withAhead } from "./search";
import { type Weights } from "./weights";
import type { Activation } from "./activations";
import { type Link, createTurnMemo } from "./playoutMemo";

interface PlayoutJob {
  option: number;
  index: number;
  opening?: HeadlessCommand | undefined;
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
  ahead?: SearchBudget["ahead"];
}

export interface SearchReply {
  id: number;

  scores: (number | null)[];
}

const memoFor = createTurnMemo();

export async function answerSearch(data: SearchRequest): Promise<SearchReply> {
  const memo = memoFor(data.root);
  const opened = new Map<number, Link>(data.jobs.map(({ option }) => [option, {}]));
  const scores: (number | null)[] = [];
  for (const { option, index, opening, seed, plan } of data.jobs) {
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
          opening,
          seed: seed,
          tuning: data.weights && { weights: data.weights },
          openingPlan: plan,
          memo,
          opened: opened.get(option),
          deadlineAt: data.deadlineAt,
          cut: withAhead(hardCut(data.cutAtHandOver), data.ahead),
        })
      );
    } catch (error) {
      console.warn("[Search worker] playout failed:", error);
      scores.push(null);
    }
  }
  return { id: data.id, scores };
}

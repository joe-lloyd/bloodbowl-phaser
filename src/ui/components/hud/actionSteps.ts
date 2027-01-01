import type { Player } from "../../../types/Player";
import type { Queued } from "./diceTrayController";
import { wordsOf } from "./rollWords";

export type Mark = "made" | "missed" | "none";

interface Try {
  seq: number;
  value: string;
  mark: Mark;
}

export interface Step {
  id: string;
  title: string;
  column: string;
  need?: string | undefined;
  note?: string | undefined;
  player?: Player | undefined;
  tries: [Try, ...Try[]];
}

export interface DiceView {
  item: Queued | null;
  open: boolean;
  steps: Step[];
}

export const NO_DICE: DiceView = { item: null, open: false, steps: [] };

const BLOCK_COLUMNS: Record<string, string> = {
  skull: "Skull",
  "both-down": "Both",
  push: "Push",
  "pow-dodge": "Pow?",
  pow: "Pow",
};

interface Judged {
  title?: string | undefined;
  value: string;
  mark: Mark;
}

const facesOf = (item: Queued) => item.rolls.flatMap(({ values }) => values);
const totalOf = (item: Queued) => facesOf(item).reduce((sum, value) => sum + value, 0);

function judgeBlock({ block = [], labels = [], chosen }: Queued): Judged {
  const face = chosen === undefined ? undefined : block[chosen];
  if (chosen === undefined || face === undefined) return { value: "", mark: "none" };
  return { title: labels[chosen], value: BLOCK_COLUMNS[face] ?? face, mark: "none" };
}

function judgeThrow(item: Queued): Judged {
  const value = String(totalOf(item));
  const isFumbled = value === "1" || (item.total ?? 0) < 2;
  if (item.state !== "failure" || isFumbled) return judgeTarget(item, undefined);
  return { title: "Wobbly", value, mark: "none" };
}

function judgeTarget(item: Queued, need: string | undefined): Judged {
  const value = String(totalOf(item));
  if (item.state === "success") return { value, mark: "made" };
  if (item.state === "failure") return { value, mark: "missed" };
  if (need === undefined) return { value, mark: "none" };
  return { value, mark: totalOf(item) >= Number.parseInt(need) ? "made" : "missed" };
}

function judge(item: Queued, need: string | undefined): Judged {
  if (!item.settled) return { value: "", mark: "none" };
  if (item.block) return judgeBlock(item);
  if (item.verdict) return { value: String(totalOf(item)), ...item.verdict };
  const type = item.rollType ?? "";
  if (type.startsWith("Throw Team-mate")) return judgeThrow(item);
  const squares = type.startsWith("Swoop") ? facesOf(item)[1] : undefined;
  if (squares === undefined) return judgeTarget(item, need);
  return { title: `${String(squares)} ${squares === 1 ? "square" : "squares"}`, value: String(squares), mark: "none" };
}

const idOf = (item: Queued) =>
  item.block ? "Block" : (item.rollType ?? "").replace(/ \(re-roll\)| Re-roll/i, "");

function freshStep(item: Queued): Step {
  const words = item.shared
    ? { title: item.shared.event, column: item.shared.event, note: item.settled ? item.result : item.title }
    : wordsOf(item.block ? "Block" : (item.rollType ?? item.title), item.result);
  const need = item.need ?? words.need;
  const { title = words.title, value, mark } = judge(item, need);
  return { ...words, id: idOf(item), title, need, player: item.player, tries: [{ seq: item.seq, value, mark }] };
}

function isAgain(last: Step, item: Queued): boolean {
  if (last.id !== idOf(item)) return false;
  const before = last.tries.at(-1);
  return item.block ? before?.value === "" : before?.mark === "missed" || /re-roll/i.test(item.rollType ?? "");
}

const isGate = ({ id }: Step) => /^(?:Loner|Pro) \(/.test(id);

function triedBefore(steps: Step[], item: Queued): { at: number; tries: Try[] } | undefined {
  const at = steps.findLastIndex((step) => !isGate(step));
  const last = steps[at];
  if (!last || !isAgain(last, item)) return undefined;
  const isSameDice = item.block && steps.slice(at + 1).some(({ tries }) => tries.at(-1)?.mark === "missed");
  return { at, tries: isSameDice ? last.tries.slice(0, -1) : last.tries };
}

const withTries = (step: Step, before: Try[]): Step => {
  const [first = step.tries[0], ...rest] = [...before, ...step.tries];
  return { ...step, tries: [first, ...rest] };
};

function withRoll(steps: Step[], item: Queued): Step[] {
  const step = freshStep(item);
  const last = steps.at(-1);
  if (last?.tries.at(-1)?.seq === item.seq) return [...steps.slice(0, -1), withTries(step, last.tries.slice(0, -1))];
  const before = triedBefore(steps, item);
  if (!before) return [...steps, step];
  return [...steps.filter((_step, index) => index !== before.at), withTries(step, before.tries)];
}

export function nextView(view: DiceView, item: Queued | null): DiceView {
  if (!item) return { ...view, open: false };
  const isSameAction = item.chain !== undefined && item.chain === view.item?.chain;
  const isSameRoll = item.seq === view.item?.seq;
  return { item, open: true, steps: withRoll(isSameAction || isSameRoll ? view.steps : [], item) };
}

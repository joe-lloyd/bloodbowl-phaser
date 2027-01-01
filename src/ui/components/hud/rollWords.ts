import { useEffect, useState } from "react";
import type { EventBus } from "../../../services/EventBus";
import { GameEventNames } from "../../../types/events";
import { MatchRegistry } from "../../../services/MatchServices";
import type { Player } from "../../../types/Player";
import { trayValues, type Queued } from "./diceTrayController";

export const wordsMode = new URLSearchParams(globalThis.location?.search ?? "").get("words") ?? "now";
if (wordsMode !== "now" && globalThis.document) document.documentElement.dataset["words"] = wordsMode;

const WORDS: [RegExp, string, string?][] = [
  [/^Really Stupid/, "Really stupid"], [/^Bone Head/, "Bone head"], [/^Unchannelled/, "Fury"], [/^Bloodlust/, "Bloodlust"],
  [/^Always Hungry \(Eat/, "Eaten?", "2+"], [/^Always Hungry/, "Hungry?", "2+"], [/^Throw Team/, "Throw"], [/^Swoop/, "Swoop"],
  [/^Team-mate Scatter/, "Scatter"], [/^Landing/, "Land"], [/^Pass/, "Pass"], [/^Catch/, "Catch"], [/^Pickup/, "Pick up"],
  [/^Dodge/, "Dodge"], [/^Rush/, "Rush"], [/^(Foul )?Armour|^Armor/, "Armour"], [/^Injury/, "Injury"], [/^Casualty/, "Casualty"], [/^Bounce/, "Bounce"], [/^Block/, "Block"],
];
export type Mark = "good" | "bad" | "plain";
export interface Try { seq: number; values: number[]; settled: boolean; mark: Mark }
export interface Step { key: string; word: string; need?: string; verdict?: string; player?: Player; tries: Try[] }

const allPlayers = () => MatchRegistry.isInitialized() ? MatchRegistry.getInstance().gameService.getTeams().flatMap((t) => t.players) : [];
const blocker = () => { const key = globalThis.__bbTestBridge?.snapshot().activePlayer as unknown as string | { id: string } | null; const id = typeof key === "string" ? key : key?.id; return allPlayers().find((p) => p.id === id); };
function open(item: Queued, before: Step | undefined): Step {
  const type = item.block ? "Block" : item.rollType ?? item.title;
  const [, word = item.shared?.event ?? type.replace(/[(:].*/, ""), need] = WORDS.find(([shape]) => shape.test(type)) ?? [];
  const name = /\((.+)\)$/.exec(type)?.[1];
  const player = allPlayers().find((p) => p.playerName === name) ?? (word === "Swoop" ? allPlayers().find((p) => p.positionName === "Doom Diver") : before?.player ?? (item.block ? blocker() : undefined));
  const told = /needs (\d+\+)/.exec(item.result)?.[1] ?? need ?? (word === "Armour" && player ? `${String(player.stats.AV)}+` : undefined);
  return { key: type, word, ...(told && { need: told }), ...(player && { player }), tries: [] };
}
function judge(item: Queued, step: Step): { mark: Mark; verdict?: string } {
  const values = trayValues(item), total = values.reduce((a, b) => a + b, 0);
  if (step.word === "Swoop") return { mark: "plain", verdict: `${String(values[1] ?? 0)} squares` };
  if (step.word === "Throw" && item.state === "failure") return total === 1 ? { mark: "bad", verdict: "Dropped" } : { mark: "plain", verdict: "Wobbly" };
  if (step.word === "Armour" && step.need) return total >= parseInt(step.need) ? { mark: "bad", verdict: "Broken" } : { mark: "good", verdict: "Holds" };
  if (step.word === "Injury") return { mark: "bad", verdict: total >= 10 ? "Casualty" : total >= 8 ? "KO" : "Stunned" };
  if (!step.need) return { mark: "plain" };
  return { mark: item.state === "success" || (item.state !== "failure" && total >= parseInt(step.need)) ? "good" : "bad" };
}

export function useRollSteps(eventBus: EventBus, current: Queued | null): { steps: Step[]; asking: boolean } {
  const [steps, setSteps] = useState<Step[]>([]);
  const [asking, setAsking] = useState(false);
  useEffect(() => {
    const clear = () => { setSteps([]); };
    const notice = (text: string) => { if (text.startsWith("Action Declared")) clear(); };
    const ask = (d: { type: string } | undefined) => { setAsking(d?.type === "reroll"); };
    const done = () => { setAsking(false); };
    eventBus.on(GameEventNames.UI_Notification, notice); eventBus.on(GameEventNames.TurnStarted, clear);
    eventBus.on(GameEventNames.DecisionRequested, ask); eventBus.on(GameEventNames.DecisionResolved, done);
    return () => { eventBus.off(GameEventNames.UI_Notification, notice); eventBus.off(GameEventNames.TurnStarted, clear); eventBus.off(GameEventNames.DecisionRequested, ask); eventBus.off(GameEventNames.DecisionResolved, done); };
  }, [eventBus]);
  useEffect(() => {
    if (!current) return;
    setSteps((before) => {
      const list = before.map((s) => ({ ...s, tries: [...s.tries] }));
      let last = list.at(-1);
      const fresh = open(current, last);
      const known = last?.tries.some((t) => t.seq === current.seq);
      if (!last || (!known && last.key !== fresh.key)) list.push((last = fresh));
      const judged = current.settled ? judge(current, last) : { mark: "plain" as const };
      const roll = { seq: current.seq, values: trayValues(current), settled: current.settled, mark: judged.mark };
      if (known) last.tries = last.tries.map((t) => (t.seq === current.seq ? roll : t)); else last.tries.push(roll);
      delete last.verdict;
      if ("verdict" in judged && judged.verdict) last.verdict = judged.verdict;
      return list;
    });
  }, [current]);
  return { steps, asking };
}

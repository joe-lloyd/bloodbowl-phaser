import { type GameType } from "../../../src/game/variants/gameTypes";
import { type Choice } from "./describe";
import { type MinedMatch } from "./schema";
import { type Lesson } from "./teacher";

export interface Disagreement {
  gameType: GameType;
  seed: number;
  lesson: Lesson;
  planner: Choice;
  search: Choice;
}

export interface Group {
  key: string;
  label: string;
  count: number;
  meanGap: number;
  weight: number;
  members: Disagreement[];
}

const toActBucket = (toAct: number) => (toAct >= 3 ? "3+ players still to act" : "1 or 2 players still to act");

const BALL_PHRASE = {
  ours: "We hold the ball",
  theirs: "They hold the ball",
  loose: "The ball is loose",
  none: "No ball on the pitch",
} as const;

const KIND_VERB = {
  move: "moves",
  block: "blocks",
  blitz: "blitzes",
  "pick-up": "picks up",
  pass: "passes",
  "hand-off": "hands off",
  foul: "fouls",
  special: "uses a special action",
} as const;

function phrase(choice: Choice): string {
  if (choice.kind !== "move") return `${KIND_VERB[choice.kind]}${choice.carrier ? " with the carrier" : ""}`;
  if (choice.carrier) return choice.intent === "score" ? "runs the carrier in" : "moves the carrier";
  return choice.intent === "reposition" ? "moves a support player" : `moves a player (${choice.intent})`;
}

export function patternOf({ lesson, planner, search }: Disagreement): { key: string; label: string } {
  const { ball, toAct } = lesson.situation;
  const [first, second] = [phrase(planner), phrase(search)];
  return {
    key: [first, second, ball, toActBucket(toAct)].join("|"),
    label: `The planner ${first}; the search ${second}. ${BALL_PHRASE[ball]}, ${toActBucket(toAct)}`,
  };
}

export function disagreementsOf(matches: readonly MinedMatch[]): Disagreement[] {
  return matches.flatMap(({ gameType, seed, lessons }) =>
    lessons.flatMap((lesson) => {
      const planner = lesson.options[0]?.choice;
      const search = lesson.options[lesson.best]?.choice;
      if (!lesson.clear || !planner || !search) return [];
      return { gameType, seed, lesson, planner, search };
    })
  );
}

export function groupsOf(disagreements: readonly Disagreement[]): Group[] {
  const byKey = new Map<string, Group>();
  for (const member of disagreements) {
    const { key, label } = patternOf(member);
    const group = byKey.get(key) ?? { key, label, count: 0, meanGap: 0, weight: 0, members: [] };
    group.members.push(member);
    byKey.set(key, group);
  }
  const groups = [...byKey.values()].map((group) => {
    const count = group.members.length;
    const meanGap = group.members.reduce((sum, m) => sum + m.lesson.gap, 0) / count;
    return { ...group, count, meanGap, weight: count * meanGap };
  });
  return groups.sort((a, b) => b.weight - a.weight);
}

export interface Rate {
  value: string;
  boards: number;
  clear: number;
}

export function ratesBy(matches: readonly MinedMatch[], facet: (lesson: Lesson, gameType: GameType) => string): Rate[] {
  const rates = new Map<string, Rate>();
  for (const { gameType, lessons } of matches)
    for (const lesson of lessons) {
      const value = facet(lesson, gameType);
      const rate = rates.get(value) ?? { value, boards: 0, clear: 0 };
      rate.boards++;
      if (lesson.clear) rate.clear++;
      rates.set(value, rate);
    }
  return [...rates.values()].sort((a, b) => a.value.localeCompare(b.value));
}

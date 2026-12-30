export const DIFFICULTIES = [
  {
    id: "standard",
    label: "Standard",
    detail:
      "Plans each turn with a game plan of its own, and sometimes takes a close second-best play.",
  },
  {
    id: "hard",
    label: "Hard",
    detail:
      "Also plays out its options before each action, and at each dice, push or follow-up choice.",
  },
  {
    id: "legend",
    label: "Legend",
    detail:
      "Plays out each option more times and takes longer over each action.",
  },
] as const;

export type Difficulty = (typeof DIFFICULTIES)[number]["id"];

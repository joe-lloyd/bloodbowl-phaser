import type { CaseGroup } from "./setup";
import { ACTIONS } from "./actionCases";
import { CHOICES } from "./choiceCases";
import { CHOMP } from "./chompCases";
import { CLOCK } from "./clockCases";
import { DEEP } from "./deepCases";
import { FOULS } from "./foulCases";
import { SKILLS } from "./skillCases";
import { TEAMMATE } from "./teammateCases";

export const EVERY_OPTION = {
  actions: ACTIONS,
  choices: CHOICES,
  chomp: CHOMP,
  clock: CLOCK,
  deep: DEEP,
  fouls: FOULS,
  skills: SKILLS,
  teammate: TEAMMATE,
} as const satisfies Record<string, CaseGroup>;

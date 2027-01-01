import type { RefereeCallStep } from "../../../types/events";

type Cause = RefereeCallStep["cause"];

interface SentOffQuestion {
  title: string;
  text: string;
  no: string;
  yes: string;
}

export function argueQuestion(name: string, cause: Cause): SentOffQuestion {
  const after = cause === "foul" ? " It is still a turnover." : "";
  return {
    title: "Argue the call?",
    text: `On a 5+, ${name} stays.${after}`,
    no: "ACCEPT IT",
    yes: "ARGUE",
  };
}

export function bribeQuestion(name: string, cause: Cause, held: number): SentOffQuestion {
  const after = cause === "foul" ? " and there is no turnover" : "";
  return {
    title: "Bribe the referee?",
    text: `On a 2+, ${name} stays${after}. You have ${String(held)} bribe${held === 1 ? "" : "s"}.`,
    no: "ACCEPT IT",
    yes: "BRIBE",
  };
}

import { type Team } from "../../types/Team";

export type SidelineStaffType = "coach" | "cheerleader" | "apothecary" | "fan";

const STAFF_INFO: Record<
  SidelineStaffType,
  {
    name: string;
    effect: string;
    countOf: (team: Team) => number;
  }
> = {
  coach: {
    name: "Assistant Coach",
    effect: "Adds to your team's Brilliant Coaching roll on the kickoff table.",
    countOf: (team) => team.coaches ?? 0,
  },
  cheerleader: {
    name: "Cheerleader",
    effect: "Adds to your team's Cheering Fans roll on the kickoff table.",
    countOf: (team) => team.cheerleaders ?? 0,
  },
  apothecary: {
    name: "Apothecary",
    effect: "May patch up one Knocked Out or injured player, once per match.",
    countOf: (team) => (team.apothecary ? 1 : 0),
  },
  fan: {
    name: "Dedicated Fan",
    effect:
      "Adds to your team's Pitch Invasion roll on the kickoff table, and to your matchday winnings.",
    countOf: (team) => team.dedicatedFans ?? 0,
  },
};

export interface SidelineCrewInfo {
  type: SidelineStaffType | null;
  name: string;
  effect: string;

  count: number;
}

export function getSidelineCrewInfo(
  type: SidelineStaffType,
  team: Team
): SidelineCrewInfo {
  const info = STAFF_INFO[type];
  return {
    type,
    name: info.name,
    effect: info.effect,
    count: info.countOf(team),
  };
}

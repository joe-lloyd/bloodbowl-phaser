const TEAMS_PATH = "/build-team";
const CLUBS_PATH = "/clubs";
const LEAGUES_PATH = "/leagues";
const COMPETITIONS_PATH = "/competitions";

export type MenuSection = "play" | "clubs" | "competitions" | "friends" | "coach";

const SECTION_PREFIXES: readonly (readonly [string, MenuSection])[] = [
  [TEAMS_PATH, "clubs"],
  [CLUBS_PATH, "clubs"],
  ["/shared-teams", "clubs"],
  [COMPETITIONS_PATH, "competitions"],
  [LEAGUES_PATH, "competitions"],
  ["/tournaments", "competitions"],
  ["/friends", "friends"],
  ["/coach", "coach"],
];

export function sectionOf(pathname: string): MenuSection {
  const match = SECTION_PREFIXES.find(
    ([prefix]) => pathname === prefix || pathname.startsWith(`${prefix}/`)
  );
  return match ? match[1] : "play";
}

export function sectionLabel(section: MenuSection, admin: boolean): string {
  switch (section) {
    case "play":
      return "Play";
    case "clubs":
      return admin ? "Clubs" : "Teams";
    case "competitions":
      return "Competitions";
    case "friends":
      return "Friends";
    case "coach":
      return "Coach";
  }
}

export function sectionHome(section: MenuSection, admin: boolean): string {
  switch (section) {
    case "play":
      return "/";
    case "clubs":
      return admin ? CLUBS_PATH : TEAMS_PATH;
    case "competitions":
      return COMPETITIONS_PATH;
    case "friends":
      return "/friends";
    case "coach":
      return "/coach";
  }
}

export interface SectionTab {
  to: string;
  label: string;
}

export const CLUB_TABS = [
  { to: CLUBS_PATH, label: "Clubs" },
  { to: TEAMS_PATH, label: "Teams" },
] as const;

export const COMPETITION_TABS = [
  { to: COMPETITIONS_PATH, label: "All" },
  { to: LEAGUES_PATH, label: "Leagues" },
  { to: "/tournaments", label: "Tournaments" },
  { to: `${COMPETITIONS_PATH}/finished`, label: "Finished" },
] as const;

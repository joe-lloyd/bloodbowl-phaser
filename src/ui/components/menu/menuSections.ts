const TEAMS_PATH = "/build-team";
const CLUBS_PATH = "/clubs";
const LEAGUES_PATH = "/leagues";
const COMPETITIONS_PATH = "/competitions";

export type MenuSection = "play" | "career" | "teams" | "competitions" | "friends" | "music" | "coach";

const SECTION_PREFIXES: readonly (readonly [string, MenuSection])[] = [
  ["/career", "career"],
  [TEAMS_PATH, "teams"],
  [CLUBS_PATH, "teams"],
  [COMPETITIONS_PATH, "competitions"],
  [LEAGUES_PATH, "competitions"],
  ["/tournaments", "competitions"],
  ["/friends", "friends"],
  ["/coach", "coach"],
  ["/music", "music"],
  ["/sound-test", "coach"],
];

export function sectionOf(pathname: string): MenuSection {
  const match = SECTION_PREFIXES.find(
    ([prefix]) => pathname === prefix || pathname.startsWith(`${prefix}/`)
  );
  return match ? match[1] : "play";
}

export function sectionLabel(section: MenuSection): string {
  switch (section) {
    case "play":
      return "Play";
    case "career":
      return "Career";
    case "teams":
      return "Teams";
    case "competitions":
      return "Competitions";
    case "friends":
      return "Friends";
    case "music":
      return "Music";
    case "coach":
      return "Coach";
  }
}

export function sectionHome(section: MenuSection): string {
  switch (section) {
    case "play":
      return "/";
    case "career":
      return "/career";
    case "teams":
      return TEAMS_PATH;
    case "competitions":
      return COMPETITIONS_PATH;
    case "friends":
      return "/friends";
    case "music":
      return "/music";
    case "coach":
      return "/coach";
  }
}

export interface SectionTab {
  to: string;
  label: string;
}

export const COMPETITION_TABS = [
  { to: COMPETITIONS_PATH, label: "All" },
  { to: LEAGUES_PATH, label: "Leagues" },
  { to: "/tournaments", label: "Tournaments" },
] as const;

export const FINISHED_COMPETITIONS_TAB = {
  to: `${COMPETITIONS_PATH}/finished`,
  label: "Finished",
} as const;

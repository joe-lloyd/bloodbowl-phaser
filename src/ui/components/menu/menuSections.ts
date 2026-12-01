const COMPETITIONS_PATH = "/competitions";

export type MenuSection =
  | "play"
  | "teams"
  | "clubs"
  | "competitions"
  | "friends"
  | "coach";

const SECTION_PREFIXES: readonly (readonly [string, MenuSection])[] = [
  ["/build-team", "teams"],
  ["/shared-teams", "teams"],
  ["/clubs", "clubs"],
  [COMPETITIONS_PATH, "competitions"],
  ["/leagues", "competitions"],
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

const SECTIONS: Record<MenuSection, { label: string; home: string }> = {
  play: { label: "Play", home: "/" },
  teams: { label: "Teams", home: "/build-team" },
  clubs: { label: "Clubs", home: "/clubs" },
  competitions: { label: "Competitions", home: COMPETITIONS_PATH },
  friends: { label: "Friends", home: "/friends" },
  coach: { label: "Coach", home: "/coach" },
};

export function sectionLabel(section: MenuSection): string {
  return SECTIONS[section].label;
}

export function sectionHome(section: MenuSection): string {
  return SECTIONS[section].home;
}

export interface SectionTab {
  to: string;
  label: string;
}

export const COMPETITION_TABS = [
  { to: COMPETITIONS_PATH, label: "All" },
  { to: "/leagues", label: "Leagues" },
  { to: "/tournaments", label: "Tournaments" },
  { to: `${COMPETITIONS_PATH}/finished`, label: "Finished" },
] as const;

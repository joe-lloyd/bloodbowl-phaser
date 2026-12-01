export type MenuSection = "play" | "clubs" | "competitions" | "friends" | "coach";

const SECTION_PREFIXES: readonly (readonly [string, MenuSection])[] = [
  ["/build-team", "clubs"],
  ["/clubs", "clubs"],
  ["/shared-teams", "clubs"],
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
      return admin ? "/clubs" : "/build-team";
    case "competitions":
      return "/leagues";
    case "friends":
      return "/friends";
    case "coach":
      return "/coach";
  }
}

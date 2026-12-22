import type { Career } from "../../../boundary/career";
import type { ActTwo, Goods } from "../../../boundary/careerActTwo";
import type { Weather } from "../../../game/rules/weather";
import { RosterName as R } from "../../../types/Team";
import { entry } from "../squad";
import { leaguePoints } from "./ledger";

export type Ground = "stadium" | "beach" | "street" | "gutter-sewer";

interface LeagueClub {
  name: string;
  roster: R;
  template: string;
  edge: number;
}

export interface LeagueFixture {
  round: number;
  club: LeagueClub;
  home: boolean;
  ground: Ground;
  weather?: Weather;
  title?: string;
  mustWin?: true;
  atCrown?: true;
  tin?: true;
  brings?: Goods;
}

export const lamplighters: LeagueClub = { name: "Lamplighters", roster: R.HUMAN, template: "human-reroll-mix-roster", edge: 1 };
export const inkEaters: LeagueClub = { name: "Ink Eaters", roster: R.SKAVEN, template: "skaven-the-reroll-mix", edge: 0 };
const saltWitches: LeagueClub = { name: "Salt Witches", roster: R.AMAZON, template: "amazon-amazons-reroll", edge: 0 };
const wake: LeagueClub = { name: "The Wake", roster: R.SHAMBLING_UNDEAD, template: "undead-reroll-roster", edge: 0 };
const gatekeepers: LeagueClub = { name: "Gatekeepers", roster: R.DWARF, template: "dwarf-1-reroll", edge: 0 };
const riveters: LeagueClub = { name: "Riveters", roster: R.ORC, template: "orc-reroll-roster", edge: 0 };
const snowcaps: LeagueClub = { name: "Snowcaps", roster: R.NORSE, template: "norse-norse-reroll", edge: 0 };

const kilnMen: LeagueClub = { name: "Kiln Men", roster: R.DWARF, template: "dwarf-1-reroll", edge: 1 };
export const crown: LeagueClub = { name: "Crown", roster: R.IMPERIAL_NOBILITY, template: "imperial-nobility-mix-1-reroll", edge: 1 };

export const leagueFixtures: readonly LeagueFixture[] = [
  { round: 1, club: inkEaters, home: true, ground: "stadium" },
  { round: 2, club: saltWitches, home: false, ground: "beach" },
  { round: 3, club: wake, home: true, ground: "stadium" },
  { round: 4, club: lamplighters, home: false, ground: "stadium" },
  { round: 5, club: gatekeepers, home: true, ground: "stadium" },
  { round: 6, club: riveters, home: false, ground: "street" },
  { round: 7, club: snowcaps, home: true, ground: "stadium" },
];

export const basinFinal: LeagueFixture = { round: 8, club: lamplighters, home: true, ground: "stadium" };

export const promotionRound = {
  steps: { round: 1, club: gatekeepers, home: true, ground: "stadium", weather: "Nice" },
  foundry: { round: 2, club: riveters, home: false, ground: "street", weather: "Rain" },
  flats: { round: 3, club: saltWitches, home: false, ground: "beach", weather: "Very Sunny" },
  inkWorks: { round: 4, club: inkEaters, home: false, ground: "gutter-sewer", weather: "Spilt Sewage" },
  eliminator: { round: 5, club: gatekeepers, home: false, ground: "stadium", weather: "Nice", mustWin: true },
  final: { round: 6, club: lamplighters, home: false, ground: "stadium", weather: "Pouring Rain", mustWin: true },
} as const satisfies Record<string, LeagueFixture>;

export const firstDivision = {
  kilnMen: { round: 1, club: kilnMen, home: false, atCrown: true, ground: "stadium", weather: "Nice" },
  crown: { round: 2, club: crown, home: false, atCrown: true, ground: "stadium", weather: "Very Sunny" },
  riveters: { round: 3, club: riveters, home: false, atCrown: true, ground: "stadium", weather: "Pouring Rain" },
} as const satisfies Record<string, LeagueFixture>;

export const returnGames = {
  sand: { round: 1, club: saltWitches, home: false, ground: "beach", weather: "Nice", brings: "roof" },
  lane: { round: 2, club: riveters, home: false, ground: "street", weather: "Normal", brings: "boots" },
  basin: { round: 3, club: kilnMen, home: true, ground: "stadium", weather: "Nice", brings: "treatment", tin: true },
} as const satisfies Record<string, LeagueFixture>;

const grounds: Record<Ground, string> = { stadium: "", beach: " on the beach", street: " in the street", "gutter-sewer": " in the sewer" };

export const vennsSeven: LeagueClub = { name: "Lamplighters", roster: R.HUMAN, template: "human-reroll-mix-roster", edge: 0 };
const sidsSix: LeagueClub = { ...vennsSeven };

export const shieldFinal: LeagueFixture = {
  round: 4, club: vennsSeven, home: true, ground: "stadium", weather: "Nice", mustWin: true, title: "The final · Lamplighters at the Basin",
};

const openGames = [
  { club: saltWitches, home: true, ground: "stadium" }, { club: riveters, home: false, ground: "street" },
  { club: kilnMen, home: true, ground: "stadium" }, { club: sidsSix, home: false, ground: "stadium" },
  { club: saltWitches, home: false, ground: "beach" }, { club: riveters, home: true, ground: "stadium" },
  { club: kilnMen, home: false, ground: "stadium" }, { club: sidsSix, home: true, ground: "stadium" },
] as const;

export const openSeason: readonly LeagueFixture[] = openGames.map((game, i) => ({
  ...game, round: i + 1, title: "Fixture " + String(i + 1) + " · " + game.club.name + (game.home ? " at home" : " away" + grounds[game.ground]),
}));


export function fixtureTitle({ round, club, home, ground, mustWin, atCrown, title }: LeagueFixture) {
  if (title !== undefined) return title;
  if (atCrown) return "Fixture " + String(round) + " · " + club.name + (club === crown ? "" : " at Crown");
  if (round === basinFinal.round) return "The Basin final · " + club.name;
  if (mustWin) return (club === lamplighters ? "Promotion final · " : "Eliminator · ") + club.name + " away";
  return "Fixture " + String(round) + " · " + club.name + (home ? " at home" : " away" + grounds[ground]);
}

interface Standing {
  club: string;
  ours: boolean;
  played: number;
  won: number;
  drawn: number;
  lost: number;
  points: number;
  scored: number;
  conceded: number;
}

export function hash(text: string) {
  let h = 0x81_1c_9d_c5;
  for (const char of text) h = Math.imul(h ^ (char.codePointAt(0) ?? 0), 0x01_00_01_93) >>> 0;
  return h;
}

const ordinal = new Intl.PluralRules("en-GB", { type: "ordinal" });
const endings: Partial<Record<Intl.LDMLPluralRule, string>> = { one: "st", two: "nd", few: "rd" };
const goals = [0, 1, 1, 2, 2, 3];
const seats = [[1, 6], [2, 5], [3, 4]] as const;

export function placeName(n: number) {
  return String(n) + (endings[ordinal.select(n)] ?? "th");
}

function otherPairs(round: number) {
  const clubs = leagueFixtures.map(f => f.club);
  const turn = [...clubs.slice(round), ...clubs.slice(0, round)];
  return seats.map(([home, away]) => [entry(turn, home), entry(turn, away)] as const);
}

function otherScore(seed: string, home: LeagueClub, away: LeagueClub) {
  const h = hash([seed, home.name, away.name].join("|"));
  return [entry(goals, h % goals.length) + home.edge, entry(goals, (h >>> 8) % goals.length) + away.edge] as const;
}

function blank(club: string, ours = false): Standing {
  return { club, ours, played: 0, won: 0, drawn: 0, lost: 0, points: 0, scored: 0, conceded: 0 };
}

export function pointsFor(scored: number, conceded: number) {
  if (scored === conceded) return leaguePoints.drawn;
  return scored > conceded ? leaguePoints.won : leaguePoints.lost;
}

function record(row: Standing, scored: number, conceded: number) {
  row.played += 1;
  row.scored += scored;
  row.conceded += conceded;
  if (scored > conceded) row.won += 1;
  else if (scored === conceded) row.drawn += 1;
  else row.lost += 1;
  row.points += pointsFor(scored, conceded);
}

function byTable(a: Standing, b: Standing) {
  return b.points - a.points || (b.scored - b.conceded) - (a.scored - a.conceded) || b.scored - a.scored || a.club.localeCompare(b.club);
}

export function standings(run: Pick<Career, "name" | "club">, two: Pick<ActTwo, "fixtures">): Standing[] {
  const own = blank(run.club, true);
  const rows = new Map(leagueFixtures.map(({ club }) => [club.name, blank(club.name)]));
  const row = (name: string) => rows.get(name) ?? blank(name);
  const played = (two.fixtures ?? []).slice(0, leagueFixtures.length);
  for (const [round, result] of played.entries()) {
    record(own, result.us, result.them);
    record(row(result.opponent), result.them, result.us);
    for (const [home, away] of otherPairs(round)) {
      const [scored, conceded] = otherScore([run.name, run.club, round].join("|"), home, away);
      record(row(home.name), scored, conceded);
      record(row(away.name), conceded, scored);
    }
  }
  return [own, ...rows.values()].sort(byTable);
}

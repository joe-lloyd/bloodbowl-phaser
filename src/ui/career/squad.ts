import type { Career } from "../../boundary/career";
import { getRosterByRosterName } from "../../data/RosterTemplates";
import { fixtureFor } from "./tour";
import { matchShirts, weekOf, type Stop } from "./week";
import { heroLook } from "./hero";
import { createPlayer, type Player, PositionKeyWord } from "../../types/Player";
import { createTeam, type Team, RosterName as R } from "../../types/Team";

export function entry<T>(items: readonly T[], index: number): T {
  const item = items[index];
  if (item === undefined) throw new Error("Missing career entry " + String(index));
  return item;
}

type Look = Pick<Player, "appearance" | "artPosition" | "playerKind">;
type Signing = readonly [string, R, (string | undefined)?, Look?];

const heroes: Record<Career["origin"], R> = {
  Human: R.HUMAN, Orc: R.ORC, Elf: R.ELVEN_UNION,
  "Chaos cultist": R.CHAOS_CHOSEN, Necromancer: R.NECROMANTIC_HORROR,
  Skaven: R.SKAVEN, Goblin: R.GOBLIN, "Wood Elf": R.WOOD_ELF,
};
const ogre = "Ogre Blocker";
const kit: Signing = ["Kit Venn", R.HUMAN];
const pip: Signing = ["Pip", R.GOBLIN];
const nell: Signing = ["Nell", R.OGRE, ogre];
const wick: Signing = ["Wick", R.SKAVEN];
const rookie: Signing = ["Minn", R.SKAVEN];
const journeyman: Signing = ["Ash", R.ORC];

export function recruit(roster: R, position?: string) {
  const { playerTemplates } = getRosterByRosterName(roster);
  return playerTemplates.find((p) => position
    ? p.positionName === position
    : p.keywords.includes(PositionKeyWord.LINEMAN)) ?? entry(playerTemplates, 0);
}

function sign(team: Team, pick: Signing, number: number) {
  const [name, roster, position] = pick;
  const player = createPlayer(structuredClone(recruit(roster, position)), team.id, number, name);
  player.artRoster = roster;
  if (roster === R.ORC && number % 2 === 1) player.appearance = { body: "f" };
  Object.assign(player, pick[3]);
  team.players.push(player);
}

function triallist(run: Career): Signing {
  return [run.name, heroes[run.origin], undefined, {
    appearance: { body: heroLook(run).body },
    ...(run.origin === "Chaos cultist" && { artPosition: "Chaos Chosen" }),
  }];
}

const brass: Signing = ["Brass", R.HUMAN];
const thalen: Signing = ["Thalen", R.DARK_ELF];
function starters(run: Career, choice: number): Signing[] {
  if (run.week && run.results.length >= 7) return [journeyman, brass, thalen, pip, wick, rookie, nell];
  return originalStarters(run, choice);
}

function originalStarters(run: Career, choice: number): Signing[] {
  const { results, crew } = run;
  const hero = triallist(run);
  if (results.length === 0) return [hero, kit, brass];
  const big = (results[1]?.choice ?? choice) === 1;
  const retired = results.length >= 6 || (results.length === 5 && choice === 1);
  return [retired ? journeyman : hero, ["Bell", crew], thalen,
    big ? nell : pip, wick, rookie, big ? pip : nell];
}

function captain(run: Career): Signing {
  const last = run.results.at(-1);
  const shirt = run.week && run.results.length === 7 ? 3 : 1;
  const played = run.results.length >= 7 || last?.choice === 1;
  return played && last?.hurt.includes(shirt) && !last.standIns?.includes(shirt)
    ? ["Stand-in 1", run.crew, undefined, { playerKind: "journeyman" }] : journeyman;
}

function replace(run: Career, pick: Signing, number: number): Signing {
  if (pick === journeyman) return captain(run);
  const history = run.results.slice(run.week && number === 3 ? 7 : Number(number !== 1));
  const regular = history.filter(r => !r.standIns?.includes(number));
  const deaths = regular.flatMap((r) => r.dead).filter((d) => d.number === number);
  const last = history.at(-1);
  if (last?.hurt.includes(number) && !last.standIns?.includes(number))
    return [`Stand-in ${String(number)}`, run.crew, undefined, { playerKind: "journeyman" }];
  if (deaths.length > 0) return [`Local ${String(number)}.${String(deaths.length)}`, run.crew];
  return pick;
}

const visitors = [R.HUMAN, R.GOBLIN, R.DWARF, R.ORC, R.ORC, R.HUMAN, R.HUMAN] as const;
const names = ["Crown Reserves", "Taproom XI", "Drain Inspectors", "Fishmongers", "Fishmongers", "Crown Academy", "Crown Academy"];

function opponent(index: number, number: number, roster: R): Signing {
  if (index === 3 && number === 1) return ["Big Walter", R.OGRE, ogre];
  if ((index === 5 || index === 6 || index >= 16) && number === 2) return kit;
  return [entry(["Brick", "Bolt", "Gravy", "Chalk", "Grit", "Latch", "Flint"], number - 1), roster];
}

export function squads(run: Career, choice: number) {
  const index = run.results.length;
  const home = createTeam(index ? run.club : "Triallists", run.crew, { primary: 0x008986, secondary: 0xffc15c }, 0);
  const game = fixtureFor(run);
  const roster = game?.roster ?? entry(visitors, index);
  const away = createTeam(game?.opponent ?? entry(names, index), roster, { primary: 0xb32042, secondary: 0xffe6be }, 0);
  const size = [3, 4, 5, 6, 6][index] ?? 7;
  const picks = starters(run, choice);
  for (let i = 1; i <= size; i++) sign(home, replace(run, entry(picks, i - 1), i), i);
  for (let i = 1; i <= size + Number(index === 2); i++) sign(away, opponent(index, i, roster), i);
  return [home, away] as const;
}

export function outingSquads(run: Career, stop: Stop, index: number) {
  const week = weekOf(run);
  const picks = [triallist(run), brass, journeyman, pip, wick, rookie, nell];
  const home = createTeam(run.club, run.crew, { primary: 0x008986, secondary: 0xffc15c }, 0);
  for (const n of matchShirts(week, stop)) {
    const pick: Signing = week.locals.has(n) ? ["Local " + String(n), run.crew] : entry(picks, n - 1);
    sign(home, pick, n);
  }
  const roster = entry(visitors, index);
  const away = createTeam(entry(names, index), roster, { primary: 0xb32042, secondary: 0xffe6be }, 0);
  const size = stop === "Crown" ? 7 : week.signed.length + 1;
  for (let n = 1; n <= size; n++) sign(away, opponent(index, n, roster), n);
  return [home, away] as const;
}

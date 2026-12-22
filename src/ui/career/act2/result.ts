import type { ActTwo, ClubPlayer, LedgerLine } from "../../../boundary/careerActTwo";
import { InjuryType, PlayerStatus, type Player } from "../../../types/Player";
import type { Team } from "../../../types/Team";
import { absence, building, following, gate, gateTaken, gloryLost, purse, quirkEffects, startsKept, touchdownBonus } from "./ledger";
import { available, entered, has, line, quirkLine } from "./quirks";
import type { LeagueFixture } from "./league";
import { roofed } from "./ground";
import { broughtHome } from "./homecoming";
import { walksOut } from "./offers";

type Casualty = "none" | "badly-hurt" | "miss-next-game" | "serious" | "dead";

interface PlayerOutcome {
  number: number;
  spp: number;
  casualty: Casualty;
  touchdowns: number;
  played?: boolean;
}

interface FixtureOutcome {
  us: number;
  them: number;
  players: PlayerOutcome[];
}

const lasting: ReadonlySet<InjuryType> = new Set([
  InjuryType.NIGGLING_INJURY, InjuryType.STAT_DECREASE_MA, InjuryType.STAT_DECREASE_ST,
  InjuryType.STAT_DECREASE_AG, InjuryType.STAT_DECREASE_PA, InjuryType.STAT_DECREASE_AV,
]);

function casualtyOf({ status, injuries }: Player): Casualty {
  if (status === PlayerStatus.DEAD || injuries.includes(InjuryType.DEAD)) return "dead";
  if (injuries.some(injury => lasting.has(injury))) return "serious";
  if (injuries.includes(InjuryType.MISS_NEXT_GAME)) return "miss-next-game";
  return injuries.includes(InjuryType.BADLY_HURT) ? "badly-hurt" : "none";
}

function awarded([us, them]: readonly [number, number], conceding: string | undefined, ours: string) {
  if (conceding === undefined) return [us, them] as const;
  if (conceding === ours) return [us, Math.max(them, us + 1)] as const;
  return [Math.max(us, them + 1), them] as const;
}

export function outcomeOf(team: Team, score: Record<string, number>, conceding?: string): FixtureOutcome {
  const scored = Object.entries(score).filter(([id]) => id !== team.id).reduce((sum, [, goals]) => sum + goals, 0);
  const [us, them] = awarded([score[team.id] ?? 0, scored], conceding, team.id);
  return {
    us,
    them,
    players: team.players.map(player => ({
      number: player.number, spp: player.spp, casualty: casualtyOf(player), touchdowns: player.careerStats?.touchdowns ?? 0, played: (player.careerStats?.matches ?? 0) > 0,
    })),
  };
}

const missed: Record<Casualty, number> = { none: 0, "badly-hurt": absence.badlyHurt, "miss-next-game": absence.missNextGame, serious: absence.serious, dead: absence.serious };

function verdict({ us, them }: FixtureOutcome): keyof typeof purse {
  if (us === them) return "drawn";
  return us > them ? "won" : "lost";
}

const cheers = { won: "Home win", drawn: "Draw", lost: "" };

function results(outcome: FixtureOutcome, { home, supporters, deaths, roof, tin }: { home: boolean; supporters: number; deaths: number; roof: number; tin: boolean }): LedgerLine[] {
  const result = verdict(outcome);
  const cheer = { won: home ? following.homeWin : 0, drawn: following.draw, lost: 0 };
  return [
    line("Winnings", { crowns: purse[result] + outcome.us * touchdownBonus }),
    tin ? line("The tin, on the way out", { crowns: Math.floor(supporters / gate.supportersPerCrown) }) : line("Gate", { crowns: home ? roof + gateTaken(supporters) : 0 }),
    line(cheers[result], { supporters: cheer[result] }),
    line("Deaths", { supporters: deaths * following.death }),
  ];
}

export function rested(player: ClubPlayer): ClubPlayer {
  return { ...player, out: Math.max(0, player.out - 1) };
}

function laidUp(player: ClubPlayer, casualty: Casualty, mended: boolean) {
  if (casualty === "none") return 0;
  const glass = has(player, "glass") ? quirkEffects.glass : 0;
  return Math.max(0, missed[casualty] + glass - (mended ? quirkEffects.stitcher : 0));
}

function crowdLines(two: ActTwo, home: boolean, report: (player: ClubPlayer) => PlayerOutcome | undefined) {
  const heroes = home ? available(two).filter(player => has(player, "hero")) : [];
  const pleasers = two.club.filter(player => has(player, "crowd") && (report(player)?.touchdowns ?? 0) > 0);
  return [
    ...heroes.map(player => quirkLine(player, "hero", { supporters: quirkEffects.hero })),
    ...pleasers.map(player => quirkLine(player, "crowd", { supporters: quirkEffects.crowd * (report(player)?.touchdowns ?? 0) })),
  ];
}

function remembered({ starts = [] }: ClubPlayer, { players }: FixtureOutcome, played = false): Pick<ClubPlayer, "starts"> {
  if (players.every(player => !player.played)) return {};
  return { starts: [...starts, played].slice(-startsKept) };
}

interface Losses {
  dead: ClubPlayer[];
  walkers: ClubPlayer[];
  fixture: number;
}

function departures(two: ActTwo, { dead, walkers, fixture }: Losses): Pick<ActTwo, "lost" | "deck"> {
  const gone = (cause: "dead" | "left") => ({ name, number }: ClubPlayer) => ({ name, number, cause, fixture });
  return {
    lost: [...two.lost, ...dead.map(gone("dead")), ...walkers.map(gone("left"))],
    deck: { ...two.deck, gone: [...two.deck.gone, ...[...dead, ...walkers].flatMap(player => player.recruit ?? [])] },
  };
}

export function replayed(two: ActTwo, { us, them }: FixtureOutcome): ActTwo {
  const score = String(us) + " – " + String(them);
  return { ...two, lines: [line((us === them ? "Drew " : "Lost ") + score + " · Play it again", {})] };
}

export function applyFixture(two: ActTwo, fixture: LeagueFixture, outcome: FixtureOutcome): ActTwo {
  const played = new Map(outcome.players.map(p => [p.number, p]));
  const report = (player: ClubPlayer) => player.out === 0 ? played.get(player.number) : undefined;
  const killed = (player: ClubPlayer) => !player.cast && report(player)?.casualty === "dead";
  const dead = two.club.filter(player => killed(player));
  const survivors = two.club.filter(player => !killed(player));
  const stitched = (player: ClubPlayer) => survivors.some(other => other !== player && has(other, "stitcher"));
  const squad = survivors.map(player => {
    const after = report(player);
    return after ? { ...player, spp: after.spp, out: laidUp(player, after.casualty, stitched(player)), ...remembered(player, outcome, after.played) } : rested(player);
  });
  const walkers = squad.filter(player => player.out === 0 && walksOut(player));
  const { seized: _returned, ...rest } = two;
  const lines = [...results(outcome, { home: fixture.home, supporters: two.supporters, deaths: dead.length, roof: roofed(two) ? building.roofGate : 0, tin: fixture.tin ?? false }), ...crowdLines(two, fixture.home, report),
    ...walkers.map(player => line(player.name + " left · Wanted to play", gloryLost))];
  return entered(broughtHome({
    ...rest,
    ...departures(two, { dead, walkers, fixture: fixture.round }),
    club: squad.filter(player => !walkers.includes(player)),
    fixtures: [...(two.fixtures ?? []), { opponent: fixture.club.name, us: outcome.us, them: outcome.them, home: fixture.home }],
    lines: [],
  }, fixture, outcome.us > outcome.them), lines);
}

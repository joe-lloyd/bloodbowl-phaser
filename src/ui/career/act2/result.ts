import type { ActTwo, ClubPlayer } from "../../../boundary/careerActTwo";
import { InjuryType, PlayerStatus, type Player } from "../../../types/Player";
import type { Team } from "../../../types/Team";
import { absence, following, gate, purse, touchdownBonus } from "./ledger";
import type { LeagueFixture } from "./league";

type Casualty = "none" | "miss-next-game" | "serious" | "dead";

interface PlayerOutcome {
  number: number;
  spp: number;
  casualty: Casualty;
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
  return injuries.includes(InjuryType.MISS_NEXT_GAME) ? "miss-next-game" : "none";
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
    players: team.players.map(player => ({ number: player.number, spp: player.spp, casualty: casualtyOf(player) })),
  };
}

const missed: Record<Casualty, number> = { none: 0, "miss-next-game": absence.missNextGame, serious: absence.serious, dead: absence.serious };

function verdict({ us, them }: FixtureOutcome): keyof typeof purse {
  if (us === them) return "drawn";
  return us > them ? "won" : "lost";
}

function earnings(outcome: FixtureOutcome, home: boolean, supporters: number) {
  const takings = home ? gate.base + Math.floor(supporters / gate.supportersPerCrown) : 0;
  return purse[verdict(outcome)] + outcome.us * touchdownBonus + takings;
}

function crowd(outcome: FixtureOutcome, home: boolean, deaths: number) {
  const cheer = { won: home ? following.homeWin : 0, drawn: following.draw, lost: 0 };
  return cheer[verdict(outcome)] + deaths * following.death;
}

function rested(player: ClubPlayer): ClubPlayer {
  return { ...player, out: Math.max(0, player.out - 1) };
}

export function applyFixture(two: ActTwo, fixture: LeagueFixture, outcome: FixtureOutcome): ActTwo {
  const played = new Map(outcome.players.map(p => [p.number, p]));
  const report = (player: ClubPlayer) => player.out === 0 ? played.get(player.number) : undefined;
  const killed = (player: ClubPlayer) => !player.cast && report(player)?.casualty === "dead";
  const dead = two.club.filter(player => killed(player));
  const club = two.club.filter(player => !killed(player)).map(player => {
    const after = report(player);
    return after ? { ...player, spp: after.spp, out: missed[after.casualty] } : rested(player);
  });
  return {
    ...two,
    club,
    lost: [...two.lost, ...dead.map(({ name, number }) => ({ name, number, cause: "dead" as const, fixture: fixture.round }))],
    deck: { ...two.deck, gone: [...two.deck.gone, ...dead.flatMap(player => player.recruit ?? [])] },
    crowns: two.crowns + earnings(outcome, fixture.home, two.supporters),
    supporters: Math.max(0, two.supporters + crowd(outcome, fixture.home, dead.length)),
    fixtures: [...(two.fixtures ?? []), { opponent: fixture.club.name, us: outcome.us, them: outcome.them, home: fixture.home }],
  };
}

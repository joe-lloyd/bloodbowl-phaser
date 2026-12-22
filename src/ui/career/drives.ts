import type { Career, Result } from "../../boundary/career";
import type { Challenge } from "../../boundary/direction";
import { achieved, objective } from "./direction";
import { applyScenario } from "../../game/applyScenario";
import { addDriveCondition } from "../../game/kickoff/driveEffects";
import { ballOf } from "../../game/rules/balls";
import type { Weather } from "../../game/rules/weather";
import type { MatchFormat } from "../../game/variants/activeMatch";
import { GamePhase, SubPhase, type GameState } from "../../types/GameState";
import { PlayerStatus } from "../../types/Player";
import type { PlayerPlacement } from "../../types/Scenario";
import { SkillType } from "../../types/Skills";
import { kitFavour, tally } from "./story";
import { bonus, cup, fixtureFor, hazard, playNumbers, type TourFixture } from "./tour";
import { weekOf, type Stop } from "./week";
import { entry, outingSquads, squads } from "./squad";

type Line = [number, number][];
interface Play extends MatchFormat {
  home: Line;
  away: Line;
  weather: Weather;
  turns: number;
  carrier: number;
  possession?: true;
}

const stadium = { gameType: "sevens", venue: "stadium", weather: "Nice" } as const;
const sewerVenue = "gutter-sewer";
const streetVenue = "gutter-street";
const gutter = "gutter-bowl";
const market = { gameType: gutter, venue: streetVenue, weather: "A Normal Day" } as const;
const wing: Line = [[12,5],[13,4],[12,7],[10,2],[8,8],[9,4],[11,9]];
const cover: Line = [[13,5],[15,6],[14,2],[17,8],[13,7],[16,4],[12,1]];
const mirror = (line: Line): Line => line.map(([x,y]) => [19-x,y]);

const plays: readonly Play[] = [
  { ...stadium, turns: 2, weather: "Pouring Rain", carrier: 1, home: wing.slice(0,3), away: cover.slice(0,3) },
  { gameType: "street-bowl", venue: "street", weather: "Normal", turns: 4, carrier: 0,
    home: [[10,3],[11,1],[9,5],[8,2]], away: [[15,0],[14,3],[15,5],[17,2]] },
  { gameType: gutter, venue: sewerVenue, weather: "No More Disgusting Than Usual", turns: 5, carrier: 5,
    home: [[10,7],[9,6],[10,3],[10,11],[9,7]], away: [[12,5],[13,8],[15,1],[13,11],[16,6],[20,7]] },
  { ...market, turns: 3, carrier: -2,
    home: [[8,7],[7,6],[10,1],[11,9],[9,13],[5,7]], away: [[10,6],[12,7],[12,4],[13,10],[14,1],[14,13]] },
  { ...market, turns: 3, carrier: 1,
    home: [[12,6],[13,7],[12,3],[13,11],[14,1],[12,13]], away: [[15,7],[17,6],[15,2],[16,13],[21,7],[19,1]] },
  { ...stadium, turns: 3, carrier: -1, home: mirror(cover), away: mirror(wing) },
  { ...stadium, turns: 3, carrier: 1, home: wing, away: cover },
];

const avenues: Record<TourFixture["ground"], [MatchFormat["gameType"], Line, Line]> = {
  stadium: ["sevens", wing, cover],
  beach: ["beach-bowl", [[11,4],[12,3],[12,6],[9,2],[9,7],[13,1],[10,5]], [[13,4],[15,5],[14,2],[17,7],[13,6],[16,3],[12,0]]],
  street: ["street-bowl", [[12,3],[14,2],[13,5],[11,1],[11,4],[14,6],[10,2]], [[15,3],[17,4],[15,1],[18,6],[14,5],[17,2],[12,0]]],
  [sewerVenue]: [gutter, [[12,7],[13,3],[10,10],[10,1],[11,7],[13,13],[10,6]], [[15,7],[17,6],[15,2],[16,13],[21,7],[19,1],[15,10]]],
  [streetVenue]: [gutter, [[12,6],[13,7],[12,3],[13,11],[14,1],[12,13],[11,4]], [[15,7],[17,6],[15,2],[16,13],[21,7],[19,1],[15,11]]],
};

function roadPlay(choice: number, game: TourFixture): Play {
  const { ground: venue, turns, weather, carrier } = game;
  const [gameType, attack, defence] = avenues[venue];
  const format = { gameType, venue, turns, weather };
  if (carrier > 0) return { ...format, home: attack, away: defence, carrier: entry(playNumbers(game), choice) };
  const last = venue === "stadium" || venue === "beach" ? 19 : 25;
  const reverse = (line: Line): Line => line.map(([x, y]) => [last - x, y]);
  return { ...format, home: reverse(defence), away: reverse(attack), carrier };
}

function place(line: Line, carrier: number): PlayerPlacement[] {
  return line.map(([x,y], playerIndex) => ({ x, y, playerIndex, ...(carrier === playerIndex + 1 && { hasBall: true }) }));
}

function deploy(run: Career, choice: number, play: Play) {
  const game = fixtureFor(run);
  if (game) {
    const home = place(play.home, play.carrier);
    const recipient = entry(playNumbers(game), choice);
    entry(home, recipient - 1).skills = [play.carrier < 0 ? SkillType.GUARD : run.talent];
    return { team1Placements: home, team2Placements: place(play.away, -play.carrier) };
  }
  return originalLineup(run, choice, play);
}

function originalLineup(run: Career, choice: number, play: Play) {
  const index = run.results.length;
  const receiver = entry([2, 6], choice);
  let carrier = play.carrier;
  if (index === 6) carrier = receiver;
  else if (index === 4) carrier = entry([1, 6], choice);
  const home = place(play.home, carrier);
  const away = place(play.away, -play.carrier);
  if (index < 6) entry(home, 0).skills = [run.talent];
  if (index === 2 && choice === 1) Object.assign(entry(home, 4), { x: 12, y: 0 });
  if (index === 3) {
    entry(away, 0).skills = [SkillType.BLOCK, SkillType.GUARD];
    const guard = entry(home, choice ? 2 : 0);
    guard.skills = [...(guard.skills ?? []), SkillType.GUARD];
  } else if (index === 6) entry(home, receiver - 1).skills = [run.talent];
  return { team1Placements: home, team2Placements: away };
}

function rerolls(run: Career, choice: number): number {
  if (run.results.length >= 7) return bonus(run);
  const [trial, pub, sewer] = run.results;
  const delivered = sewer?.side === "us" && sewer.number === 5;
  const favour = kitFavour(trial);
  const purse = tally(run.results, 3).margin > 0;
  return rerollFor(run.results.length, [trial?.side !== "us", pub?.side === "us", delivered, favour, choice === 1, purse]);
}

function rerollFor(index: number, earned: boolean[]) {
  return Number(earned[index - 1] ?? false);
}

function carryScore(run: Career, teams: ReturnType<typeof squads>, state: GameState) {
  if (run.week && run.results.length === 4) return;
  if (run.results.length >= 17) {
    const { home, away } = cup(run.results);
    state.score[teams[0].id] = home;
    state.score[teams[1].id] = away;
    return;
  }
  if (![4, 6].includes(run.results.length)) return;
  const earlier = run.results.at(-1);
  state.score[teams[0].id] = Number(earlier?.side === "us");
  state.score[teams[1].id] = Number(earlier?.side === "them");
  state.turn.isHalf2 = true;
}

function driveRules(state: GameState, game: TourFixture | undefined) {
  if (state.venue === sewerVenue) addDriveCondition(state, "sticky-sludge");
  const extra = game && hazard(game);
  if (extra) addDriveCondition(state, extra.effect);
}

export function prepareDrive(run: Career, choice: number, challenge: Challenge | null = null) {
  const teams = squads(run, choice);
  const game = fixtureFor(run);
  const base = game ? roadPlay(choice, game) : entry(plays, run.results.length);
  const play = challenge ? { ...base, turns: challenge.turns } : base;
  const setup = deploy(run, choice, play);
  const rolls = challenge?.rerolls ?? rerolls(run, choice);
  return begin({ teams, play, run, choice, challenge, setup, rolls });
}

interface Kickoff {
  teams: ReturnType<typeof squads>;
  play: Play;
  run: Career;
  choice: number;
  challenge: Challenge | null;
  setup: ReturnType<typeof deploy>;
  rolls: number;
}

type Opening = Pick<Kickoff, "teams" | "play" | "setup" | "rolls">;

function kickoff(club: string, { teams, play, setup, rolls }: Opening) {
  const { carrier, weather, gameType, venue } = play;
  const state = applyScenario({
    id: venue, name: club, description: venue,
    setup: {
      ...setup,
      activeTeam: carrier < 0 ? "team2" : "team1",
      turn: 7 - play.turns, phase: GamePhase.PLAY, subPhase: SubPhase.TURN_RECEIVING,
      weather, teamRerolls: { team1: rolls, team2: 0 },
      ...(carrier === 0 && { ballPosition: { x: 12, y: 0 } }),
    },
  }, ...teams);
  state.gameType = gameType;
  state.venue = venue;
  return { state, kicking: teams[carrier < 0 ? 0 : 1].id };
}

function begin({ teams, play, run, choice, challenge, setup, rolls }: Kickoff) {
  const game = fixtureFor(run);
  const opening = kickoff(run.club, { teams, play, setup, rolls });
  driveRules(opening.state, game);
  carryScore(run, teams, opening.state);
  return { index: run.results.length, call: game?.call, challenge, teams, opening, choice, play };
}

export type Drive = ReturnType<typeof prepareDrive> & { stop?: Stop; task?: string };

const offTheRecord = -1;

const practiceWeather = { stadium: "Nice", street: "Normal", [sewerVenue]: "No More Disgusting Than Usual", [streetVenue]: "A Normal Day", beach: "Nice" } as const;

type Hazard = NonNullable<ReturnType<typeof hazard>>["effect"];

interface Scrimmage {
  turns: number;
  ground: keyof typeof practiceWeather;
  weather?: Weather;
  possession?: true;
  hazard?: Hazard;
}

export function scrimmage(club: string, teams: Kickoff["teams"], { turns, ground: venue, weather = practiceWeather[venue], possession, hazard: effect }: Scrimmage): Drive {
  const [gameType, attack, defence] = avenues[venue];
  const play: Play = {
    gameType, venue, weather, turns, carrier: 1, ...(possession && { possession }),
    home: attack.slice(0, teams[0].players.length), away: defence.slice(0, teams[1].players.length),
  };
  const setup = { team1Placements: place(play.home, play.carrier), team2Placements: place(play.away, -play.carrier) };
  const opening = kickoff(club, { teams, play, setup, rolls: 0 });
  if (effect) addDriveCondition(opening.state, effect);
  return { index: offTheRecord, call: undefined, challenge: null, teams, opening, choice: 0, play };
}

function ground(stop: Stop, index: number) {
  if (stop === "Crown") return index;
  if (stop === "Pip") return 1;
  if (stop === "Wick") return 2;
  if (stop === "Nell") return 3;
  return 0;
}

function streetPlay(stop: Stop, index: number, carrier: number) {
  if (stop === "Brass") return { ...stadium, home: wing, away: cover, carrier, turns: 4 };
  const play = { ...entry(plays, index) };
  if (stop === "Pip") return { ...play, home: avenues.street[1], away: avenues.street[2] };
  if (stop === "Wick" || index === 6) play.carrier = carrier;
  return play;
}

export function prepareOuting(run: Career, stop: Stop, choice: number): Drive {
  const index = ground(stop, run.results.length);
  const teams = outingSquads(run, stop, index);
  const [home, away] = teams;
  const play = streetPlay(stop, index, index === 6 ? choice + 1 : home.players.length);
  const team1Placements = place(play.home.slice(0, home.players.length), play.carrier);
  const team2Placements = place(play.away.slice(0, away.players.length), -play.carrier);
  const hero = home.players.findIndex(p => p.number === 1);
  if (hero !== -1) entry(team1Placements, hero).skills = [run.talent];
  if (stop === "Nell") entry(team2Placements, 0).skills = [SkillType.BLOCK, SkillType.GUARD];
  const rolls = stop === "Crown" ? weekOf(run).drills + Number(kitFavour(run.results[0]) && index === 6) : Number(run.results.length === 1);
  const setup = { team1Placements, team2Placements };
  const drive = begin({ teams, play, run, choice, setup, rolls, challenge: null });
  return { ...drive, index, stop };
}

function winner(drive: Drive, state: GameState, scoring?: string): Result["side"] {
  const [home, away] = drive.teams;
  if (scoring) return scoring === home.id ? "us" : "them";
  if (drive.play.carrier !== 0 && !drive.play.possession) return "draw";
  if (home.players.some(p => ballOf(state, p) !== undefined)) return "us";
  return away.players.some(p => ballOf(state, p) !== undefined) ? "them" : "draw";
}

function protectedShirts(drive: Drive) {
  if (drive.stop) return [];
  if (drive.index === 0) return [2, 3];
  const retired = drive.index >= 6 || (drive.index === 5 && drive.choice === 1);
  return retired ? [1, 4, 5, 6, 7] : [4, 5, 6, 7];
}

function record(drive: Drive, state: GameState, goal?: { teamId: string; scorerId?: string }): Result {
  const [home, away] = drive.teams;
  const losses = home.players.filter(p => p.status === PlayerStatus.DEAD);
  const protectedNumbers = protectedShirts(drive);
  const injured = home.players.filter(p => p.status === PlayerStatus.INJURED);
  const standIns = home.players.filter(p => p.playerKind === "journeyman").map(p => p.number);
  const saved = losses.filter(p => protectedNumbers.includes(p.number) && !standIns.includes(p.number));
  const scorer = [...home.players, ...away.players].find(p => p.id === goal?.scorerId);
  return {
    side: winner(drive, state, goal?.teamId),
    scorer: scorer?.playerName ?? "", number: scorer?.number ?? 0,
    choice: drive.choice, turns: state.turn.turnNumber + drive.play.turns - 6,
    standIns,
    hurt: [...injured, ...saved].map(p => p.number),
    dead: losses.filter(p => !saved.includes(p)).map(p => ({ number: p.number, name: p.playerName })),
  };
}

export function finish(drive: Drive, state: GameState, goal?: { teamId: string; scorerId?: string }): Result {
  const result = record(drive, state, goal);
  const c = drive.challenge;
  if (c) result.objective = { task: objective(c), met: achieved(c, result) };
  return result;
}

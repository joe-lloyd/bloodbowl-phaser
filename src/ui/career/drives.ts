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
import { entry, squads } from "./squad";

type Line = [number, number][];
interface Play extends MatchFormat {
  home: Line;
  away: Line;
  weather: Weather;
  turns: number;
  carrier: number;
}

const stadium = { gameType: "sevens", venue: "stadium", weather: "Nice" } as const;
const market = { gameType: "gutter-bowl", venue: "gutter-street", weather: "A Normal Day" } as const;
const wing: Line = [[12,5],[13,4],[12,7],[10,2],[8,8],[9,4],[11,9]];
const cover: Line = [[13,5],[15,6],[14,2],[17,8],[13,7],[16,4],[12,1]];
const mirror = (line: Line): Line => line.map(([x,y]) => [19-x,y]);

const plays: readonly Play[] = [
  { ...stadium, turns: 2, weather: "Pouring Rain", carrier: 1, home: wing.slice(0,3), away: cover.slice(0,3) },
  { gameType: "street-bowl", venue: "street", weather: "Normal", turns: 4, carrier: 0,
    home: [[10,3],[11,1],[9,5],[8,2]], away: [[15,0],[14,3],[15,5],[17,2]] },
  { gameType: "gutter-bowl", venue: "gutter-sewer", weather: "No More Disgusting Than Usual", turns: 5, carrier: 5,
    home: [[10,7],[9,6],[10,3],[10,11],[9,7]], away: [[12,5],[13,8],[15,1],[13,11],[16,6],[20,7]] },
  { ...market, turns: 3, carrier: -2,
    home: [[8,7],[7,6],[10,1],[11,9],[9,13],[5,7]], away: [[10,6],[12,7],[12,4],[13,10],[14,1],[14,13]] },
  { ...market, turns: 3, carrier: 1,
    home: [[12,6],[13,7],[12,3],[13,11],[14,1],[12,13]], away: [[15,7],[17,6],[15,2],[16,13],[21,7],[19,1]] },
  { ...stadium, turns: 3, carrier: -1, home: mirror(cover), away: mirror(wing) },
  { ...stadium, turns: 3, carrier: 1, home: wing, away: cover },
];

function place(line: Line, carrier: number): PlayerPlacement[] {
  return line.map(([x,y], playerIndex) => ({ x, y, playerIndex, ...(carrier === playerIndex + 1 && { hasBall: true }) }));
}

function deploy(run: Career, choice: number, play: Play) {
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
  const [trial, pub, sewer] = run.results;
  const delivered = sewer?.side === "us" && sewer.number === 5;
  const favour = kitFavour(trial);
  const purse = tally(run.results, 3).margin > 0;
  return rerollFor(run.results.length, [trial?.side !== "us", pub?.side === "us", delivered, favour, choice === 1, purse]);
}

function rerollFor(index: number, earned: boolean[]) {
  return Number(earned[index - 1] ?? false);
}

function applyFirstHalf(run: Career, teams: ReturnType<typeof squads>, state: GameState) {
  if (![4, 6].includes(run.results.length)) return;
  const earlier = run.results.at(-1);
  state.score[teams[0].id] = Number(earlier?.side === "us");
  state.score[teams[1].id] = Number(earlier?.side === "them");
  state.turn.isHalf2 = true;
}

export function prepareDrive(run: Career, choice: number, challenge: Challenge | null = null) {
  const teams = squads(run, choice);
  const base = entry(plays, run.results.length);
  const play = challenge ? { ...base, turns: challenge.turns } : base;
  const { carrier, weather, gameType, venue } = play;
  const state = applyScenario({
    id: venue, name: run.club, description: venue,
    setup: {
      ...deploy(run, choice, play),
      activeTeam: carrier < 0 ? "team2" : "team1",
      turn: 7 - play.turns, phase: GamePhase.PLAY, subPhase: SubPhase.TURN_RECEIVING,
      weather, teamRerolls: { team1: challenge?.rerolls ?? rerolls(run, choice), team2: 0 },
      ...(carrier === 0 && { ballPosition: { x: 12, y: 0 } }),
    },
  }, ...teams);
  state.gameType = gameType;
  state.venue = venue;
  if (venue === "gutter-sewer") addDriveCondition(state, "sticky-sludge");
  const kicking = teams[carrier < 0 ? 0 : 1].id;
  applyFirstHalf(run, teams, state);
  return { index: run.results.length, challenge, teams, opening: { state, kicking }, choice, play };
}

export type Drive = ReturnType<typeof prepareDrive>;

function winner(drive: Drive, state: GameState, scoring?: string): Result["side"] {
  const [home, away] = drive.teams;
  if (scoring) return scoring === home.id ? "us" : "them";
  if (drive.play.carrier !== 0) return "draw";
  if (home.players.some(p => ballOf(state, p) !== undefined)) return "us";
  return away.players.some(p => ballOf(state, p) !== undefined) ? "them" : "draw";
}

function record(drive: Drive, state: GameState, goal?: { teamId: string; scorerId?: string }): Result {
  const [home, away] = drive.teams;
  const losses = home.players.filter(p => p.status === PlayerStatus.DEAD);
  const retired = drive.index === 6 || (drive.index === 5 && drive.choice === 1);
  const protectedNumbers = drive.index === 0 ? [2,3] : [4,5,6,7];
  if (retired) protectedNumbers.push(1);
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

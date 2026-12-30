import {
  loadRustModule,
  readOnlineState,
  readRivalChoice,
  type RustRival,
} from "../../src/boundary/rustHost";
import { getActiveOnlineMatch } from "../../src/network/OnlineMatch";
import type { RustMatch } from "../../src/rust/RustMatch";
import { GamePhase } from "../../src/types/GameState";
import type { Difficulty } from "../../src/game/difficulty";
import { twoBallViolations } from "../../src/simulation/ballInvariants";
import { placings } from "../../src/game/deathbowl/placings";
import { GameEventNames } from "../../src/types/events";
import type { GameSnapshot } from "../../src/headless/serialization";
import type { PendingDecision, HeadlessCommand } from "../../src/headless/protocol";

let coach: { match: RustMatch; difficulty: Difficulty; rival: RustRival } | undefined;

async function choose(match: RustMatch, difficulty: Difficulty) {
  if (coach?.match !== match || coach.difficulty !== difficulty) {
    const { Rival } = await loadRustModule();
    coach?.rival.free();
    const { kind, text } = match.opening;
    coach = { match, difficulty, rival: Rival[kind](text, difficulty, 7) };
  }
  const { rival } = coach;
  if (rival.checksum() !== match.host.checksum()) {
    rival.resync(match.host.onlineState());
    rival.takeAccepted();
  }
  const choice = rival.choose();
  return choice ? readRivalChoice(choice) : null;
}

export async function next() {
  const match = globalThis.__rustMatch;
  if (!match) return { over: false, waiting: true };
  const online = getActiveOnlineMatch();
  const { snapshot, pending } = readOnlineState(match.host.onlineState());
  if (snapshot.phase === GamePhase.GAME_OVER) return { over: true };
  if (online && !online.mayAct()) return { over: false, waiting: true };
  const choice = await choose(match, "standard");
  return {
    over: false,
    phase: snapshot.phase,
    subPhase: snapshot.subPhase,
    pending,
    teamId: choice?.teamId,
    team1Id: match.teams[0].id,
    candidate: choice && { ...choice, kind: choice.commands[0]?.type },
    board: seatBoard(snapshot, pending?.type),
    debug: { ball: snapshot.ballPosition, note: choice?.note },
  };
}

export async function probeSeed(code: string) {
  const { fetchLobby, seedFor } = await import("../../src/firebase/lobby");
  const lobby = await fetchLobby(code);
  if (!lobby) return { error: "no lobby" };
  return {
    commits: Object.keys(lobby.seedCommits ?? {}).length,
    reveals: Object.keys(lobby.seedReveals ?? {}).length,
    seed: await seedFor(lobby).catch((error: Error) => error.message),
  };
}

export function mayAct(): boolean {
  return getActiveOnlineMatch()?.mayAct() ?? true;
}

export function reset() {
  coach?.rival.free();
  coach = undefined;
}

export function view() {
  const match = globalThis.__rustMatch;
  if (!match) return null;
  const players: Record<string, string> = {};
  for (const team of match.teams) {
    for (const { id } of team.players) {
      const [x, y, visible, , benched] = match.host.playerPose(id).subarray(2);
      players[id] = visible && !benched ? `${String(x)},${String(y)}` : "off";
    }
  }
  const ball = [...match.host.ballPose()];
  const scoreboard = document.querySelector('[data-testid="scoreboard"]');
  const hud = (scoreboard?.textContent ?? "").replaceAll(/\s+/g, " ").trim();
  return { players, ball, hud };
}

export function installOverlay(label: string) {
  const id = "bb-recording-strip";
  document.querySelector(`#${id}`)?.remove();
  const strip = document.createElement("div");
  strip.id = id;
  strip.style.cssText =
    "position:fixed;left:50%;bottom:6px;transform:translateX(-50%);z-index:99999;" +
    "font:600 22px/1.2 ui-monospace,Menlo,monospace;padding:6px 16px;border-radius:8px;" +
    "background:rgba(5,8,14,0.88);color:#e6e1d6;border:2px solid #444;pointer-events:none";
  document.body.append(strip);
  const tick = () => {
    if (!strip.isConnected) return;
    const match = getActiveOnlineMatch();
    const acting = match?.mayAct() ?? false;
    const now = new Date();
    const clock = `${now.toLocaleTimeString("en-GB")}.${String(now.getMilliseconds()).padStart(3, "0")}`;
    strip.textContent = `${label}  ${clock}  ${acting ? "YOUR MOVE" : "WAITING"}`;
    strip.style.borderColor = acting ? "#3fbf6a" : "#c9a227";
    strip.style.color = acting ? "#9cf0b4" : "#f1d27a";
    requestAnimationFrame(tick);
  };
  tick();
}

export function stateDump() {
  const match = globalThis.__rustMatch;
  if (!match) return null;
  const { snapshot, pending, rng, matchStats } = readOnlineState(match.host.onlineState());
  return { checksum: match.host.checksum(), snapshot, pending, rng, stats: matchStats };
}

function seatBoard(snapshot: GameSnapshot, pendingType: string | undefined) {
  return JSON.stringify([
    snapshot.activePlayer,
    snapshot.ballPosition,
    snapshot.extraBalls,
    snapshot.activeTeamId,
    snapshot.turn.turnNumber,
    pendingType,
    snapshot.teams.map((t) =>
      t.players.map((p) => [p.position?.x, p.position?.y, p.status])
    ),
  ]);
}

interface SeatCandidate {
  kind: HeadlessCommand["type"];
  label: string;
  commands: HeadlessCommand[];
}

export type SeatNext =
  | { over: true }
  | { over: false; waiting: true; board: string }
  | {
      over: false;
      waiting: false;
      phase: string;
      pending: PendingDecision | null;
      teamId: string;
      candidate: SeatCandidate;
      board: string;
    };

export async function seatNext(difficulty: Difficulty): Promise<SeatNext> {
  const match = globalThis.__rustMatch;
  const online = getActiveOnlineMatch();
  if (!match || !online) return { over: false, waiting: true, board: "" };
  countSeats(match);
  const { snapshot, pending } = readOnlineState(match.host.onlineState());
  if (snapshot.phase === GamePhase.GAME_OVER) return { over: true };
  const board = seatBoard(snapshot, pending?.type);
  if (!online.mayAct()) return { over: false, waiting: true, board };
  const choice = await choose(match, difficulty);
  const first = choice?.commands[0];
  if (!choice || choice.teamId !== online.myTeamId || !first)
    return { over: false, waiting: true, board };
  return {
    over: false,
    waiting: false,
    phase: snapshot.phase,
    pending,
    teamId: choice.teamId,
    candidate: { kind: first.type, label: choice.label, commands: choice.commands },
    board,
  };
}

interface SeatCounts {
  watched: RustMatch | null;
  awarded: Record<string, number>;
  turns: Record<string, number>;
}

const seatCounts: SeatCounts = { watched: null, awarded: {}, turns: {} };

function countSeats(g: RustMatch) {
  if (seatCounts.watched === g) return;
  seatCounts.watched = g;
  seatCounts.awarded = {};
  seatCounts.turns = {};
  g.eventBus.on(GameEventNames.PointsAwarded, ({ teamId, points }) => {
    seatCounts.awarded[teamId] = (seatCounts.awarded[teamId] ?? 0) + points;
  });
  g.eventBus.on(GameEventNames.TurnStarted, ({ teamId }) => {
    seatCounts.turns[teamId] = (seatCounts.turns[teamId] ?? 0) + 1;
  });
}

export function seatTally() {
  const match = globalThis.__rustMatch;
  if (!match) return null;
  const snapshot = readOnlineState(match.host.onlineState()).snapshot;
  const { awarded, turns } = seatCounts;
  const tallies = snapshot.teams.map(({ id }) => ({
    teamId: id,
    points: snapshot.points?.[id] ?? 0,
    touchdowns: snapshot.score[id] ?? 0,
  }));
  return {
    phase: snapshot.phase,
    teams: snapshot.teams.map(({ id, name }) => ({ id, name })),
    awarded,
    turns,
    findings: twoBallViolations(snapshot),
    places: placings(tallies),
  };
}

export type SeatTally = ReturnType<typeof seatTally>;

export function seatDebug() {
  const match = globalThis.__rustMatch;
  if (!match) return null;
  const state = match.service.getState();
  return JSON.stringify({
    phase: state.phase,
    subPhase: state.subPhase,
    activeTeamId: state.activeTeamId,
    turnTeamId: state.turn.teamId,
    turnNumber: state.turn.turnNumber,
    activePlayer: state.activePlayer,
    scoringTeamIds: state.turn.scoringTeamIds,
    pending: match.mirror.pending,
    mayAct: getActiveOnlineMatch()?.mayAct(),
  });
}

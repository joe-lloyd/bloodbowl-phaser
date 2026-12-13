import {
  finishMatch,
  type LobbyDoc,
  nextTurnDeadline,
  playHold,
  setCoinFlipChoice,
  setCoinFlipReady,
  setTurnDeadline,
} from "../../src/firebase/lobby";
import { type OnlineMatch } from "../../src/network/OnlineMatch";
import { weatherRolled } from "../../src/services/gameService/matchStart";
import { ServiceContainer } from "../../src/services/ServiceContainer";
import { GamePhase, SubPhase } from "../../src/types/GameState";
import { type Say } from "./log";
import { type Send } from "./sender";

export interface Table {
  code: string;
  uid: string;
  say: Say;
  send: Send;
  match: OnlineMatch;
  lastBeat: number | null;
}

const engine = () => ServiceContainer.getInstance().gameService;

function opponentOf(table: Table, lobby: LobbyDoc): string | null {
  return lobby.hostUid === table.uid ? lobby.guestUid : lobby.hostUid;
}

export function holdPlay(table: Table, lobby: LobbyDoc): void {
  const opponentUid = opponentOf(table, lobby);
  const link = { state: "online" as const, confirmedSeen: table.lastBeat };
  if (opponentUid && playHold({ lobby, opponentUid, link })) {
    table.match.setClockPaused("opponent-away");
    return;
  }
  table.match.setClockPaused(lobby.timer?.pausedBy ? "timeout" : null);
}

export function agreeToEnd(table: Table, lobby: LobbyDoc): void {
  if (!lobby.endRequestBy || lobby.endRequestBy === table.uid) return;
  table.send("agree to end the match", async () => {
    table.say("the other coach ended the match");
    await finishMatch(table.code, "finished");
  });
}

function readyForWeather(table: Table): void {
  const state = engine().getState();
  if (state.phase !== GamePhase.SETUP || state.subPhase !== SubPhase.INTRO) return;
  if (weatherRolled(state) || state.weatherReady?.includes(table.match.myTeamId)) return;
  table.send("ready for the weather", () =>
    Promise.resolve(engine().readyForWeather(table.match.myTeamId))
  );
}

function shoppingDone(table: Table): boolean {
  const pregame = engine().getState().pregameInducements;
  return !pregame || (pregame.complete === true && !table.match.pendingDecision());
}

function tossCoin(table: Table, lobby: LobbyDoc): void {
  const coin = lobby.coinFlip ?? {};
  if (coin.kickingTeamId || !weatherRolled(engine().getState()) || !shoppingDone(table)) return;
  const host = table.match.role === "host";
  if (!(host ? coin.hostReady : coin.guestReady)) {
    table.send("ready for the coin toss", () => setCoinFlipReady(table.code, host));
    return;
  }
  if (coin.winnerTeamId !== table.match.myTeamId) return;
  const receiving = table.match.myTeamId;
  const kicking = table.match.teams.find((team) => team.id !== receiving)?.id;
  if (kicking) table.send("receive", () => setCoinFlipChoice(table.code, kicking));
}

export function playPregame(table: Table, lobby: LobbyDoc): void {
  readyForWeather(table);
  tossCoin(table, lobby);
}

function turnKey(): string {
  const { turn } = engine().getState();
  return `${turn.teamId}:${String(turn.isHalf2 ? 2 : 1)}:${String(turn.turnNumber)}`;
}

export function startTurnClock(table: Table, turnSeconds: number): void {
  if (turnSeconds <= 0 || engine().getActiveTeamId() !== table.match.myTeamId) return;
  setTurnDeadline(table.code, nextTurnDeadline(turnSeconds, Date.now()), turnKey()).catch(() => undefined);
}

export async function rollMvp(table: Table, lobby: LobbyDoc | null): Promise<void> {
  if (!lobby?.settings.progressionEnabled) return;
  const stats = ServiceContainer.getInstance().matchStats;
  const teamId = table.match.myTeamId;
  if (stats.summary().players.some((player) => player.teamId === teamId && player.mvps > 0)) return;
  const response = await table.match.runProgressionCommand({
    type: "award-mvp",
    teamId,
    nominatedPlayerIds: stats.getEligibleMvpPlayers(teamId).slice(0, 6),
  });
  if (!response.ok) table.say(`the MVP roll was refused: ${response.reason ?? "no reason given"}`);
}

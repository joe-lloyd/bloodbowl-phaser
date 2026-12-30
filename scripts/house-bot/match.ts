import { appendFileSync } from "node:fs";
import { setTimeout as sleep } from "node:timers/promises";
import type { AuthUser } from "../../src/firebase/session";
import {
  clearActiveMatchCode,
  type LobbyDoc,
  seedFor,
} from "../../src/firebase/lobby";
import { watchMatch } from "../../src/firebase/matchPresence";
import { fetchMatch } from "../../src/firebase/matchSaves";
import { noDelay } from "../../src/game/core/GameFlowManager";
import { createHeadlessOnlineMatch } from "../../src/network/headlessOnlineMatch";
import type { OnlineMatch } from "../../src/network/OnlineMatch";
import { EventBus } from "../../src/services/EventBus";
import { ServiceContainer } from "../../src/services/ServiceContainer";
import { type Coach } from "../../src/simulation/coach";
import { GameEventNames } from "../../src/types/events";
import { GamePhase } from "../../src/types/GameState";
import { reason, type Say } from "./log";
import { agreeToEnd, holdPlay, opponentAway, playPregame, rollMvp, type Table } from "./matchDuties";
import { keepTurnClock, startTurnClock } from "./turnClock";
import { sender } from "./sender";

const CHECK_MS = 500;
const SETTLE_MS = 3000;
const START_GRACE_MS = 5000;

type Ending =
  | { ending: "finished" }
  | { ending: "conceded"; concededBy: string }
  | { ending: "opponent left" }
  | { ending: "crash"; error: string };

interface Live {
  lobby: LobbyDoc | "closed" | null;
  fatal: string | null;
  opened: number;
}

export interface Seating {
  code: string;
  user: AuthUser;
  coach: Coach & { close?(): void };
  say: Say;
  results: string;
}

function fullTime(match: OnlineMatch): Ending {
  const result = ServiceContainer.getInstance().gameService.getState().result;
  if (!result || result.reason === "completed") return { ending: "finished" };
  const conceding = match.teams.find(({ id }) => id === result.concedingTeamId);
  return { ending: "conceded", concededBy: conceding?.name ?? "unknown" };
}

function closed(lobby: Live["lobby"]): boolean {
  return lobby === "closed" || lobby?.status === "finished" || lobby?.status === "abandoned";
}

function tendTable(table: Table, live: Live): void {
  const lobby = live.lobby;
  if (Date.now() - live.opened < START_GRACE_MS) {
    table.match.setClockPaused("opponent-away");
    return;
  }
  if (!lobby || lobby === "closed") return;
  const away = opponentAway(table, lobby);
  holdPlay(table, lobby, away);
  keepTurnClock(table, lobby, away);
  agreeToEnd(table, lobby);
  playPregame(table, lobby);
}

async function ending(table: Table, live: Live): Promise<Ending | null> {
  if (live.fatal) return { ending: "crash", error: live.fatal };
  if (ServiceContainer.getInstance().gameService.getPhase() === GamePhase.GAME_OVER) {
    await rollMvp(table, live.lobby === "closed" ? null : live.lobby);
    return fullTime(table.match);
  }
  if (closed(live.lobby)) return { ending: "opponent left" };
  tendTable(table, live);
  return null;
}

async function playOut(table: Table, live: Live): Promise<Ending> {
  for (;;) {
    const ended = await ending(table, live);
    if (ended) return ended;
    await sleep(CHECK_MS);
  }
}

function record({ seating, match, startedAt }: { seating: Seating; match: OnlineMatch; startedAt: string }, ending: Ending): void {
  const score = ServiceContainer.getInstance().gameService.getState().score;
  const line = {
    code: seating.code,
    startedAt,
    endedAt: new Date().toISOString(),
    ...ending,
    teams: match.teams.map((team) => ({
      team: team.name,
      roster: team.rosterName,
      coach: team.coachName ?? null,
      score: score[team.id] ?? 0,
    })),
  };
  appendFileSync(seating.results, `${JSON.stringify(line)}\n`);
  seating.say(`match ${seating.code} result: ${JSON.stringify(line)}`);
}

function follow(table: Table, live: Live, turnSeconds: number): () => void {
  const stopWatching = watchMatch({
    code: table.code,
    uid: table.uid,
    onLobby: (lobby) => {
      live.lobby = lobby ?? "closed";
    },
    onLink: ({ confirmedSeen }) => {
      table.lastBeat = confirmedSeen;
    },
  });
  const stopFatal = table.match.onFatalError((message) => {
    live.fatal = message;
  });
  const onTurn = () => {
    startTurnClock(table, turnSeconds);
  };
  const bus = ServiceContainer.getInstance().eventBus;
  bus.on(GameEventNames.TurnStarted, onTurn);
  return () => {
    stopWatching();
    stopFatal();
    bus.off(GameEventNames.TurnStarted, onTurn);
  };
}

async function openTable(seating: Seating, lobby: LobbyDoc): Promise<Table> {
  const match = createHeadlessOnlineMatch({
    lobby,
    user: seating.user,
    eventBus: new EventBus(),
    seed: await seedFor(lobby),
    computer: { coach: seating.coach },
    delay: noDelay,
  });
  match.setClockPaused("opponent-away");
  const send = sender({ say: seating.say, label: `match ${seating.code}` });
  return { code: seating.code, uid: seating.user.uid, say: seating.say, send, match, lastBeat: null, clock: { stopped: null, endedFor: null, staleDeadline: null } };
}

export async function playMatch(seating: Seating): Promise<void> {
  const lobby = await fetchMatch(seating.code);
  if (lobby?.status !== "active") {
    seating.say(`match ${seating.code} is not being played`);
    await clearActiveMatchCode(seating.user.uid);
    return;
  }
  const table = await openTable(seating, lobby);
  const live: Live = { lobby, fatal: null, opened: Date.now() };
  const stop = follow(table, live, lobby.settings.turnSeconds);
  const played = { seating, match: table.match, startedAt: new Date().toISOString() };
  seating.say(`match ${seating.code} started`);
  try {
    record(played, await playOut(table, live));
  } catch (error) {
    record(played, { ending: "crash", error: reason(error) });
    throw error;
  } finally {
    stop();
  }
  await sleep(SETTLE_MS);
  table.match.close();
  await clearActiveMatchCode(seating.user.uid);
  seating.say(`match ${seating.code} over`);
}

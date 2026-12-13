import { setTimeout as sleep } from "node:timers/promises";
import {
  commitSeed,
  leaveGuestSeat,
  type LobbyDoc,
  lobbyGameType,
  revealSeed,
  selectTeam,
  setReady,
  subscribeLobby,
  teamFitsLobby,
} from "../../src/firebase/lobby";
import { houseBotTeam } from "../../src/social/houseBotTeam";
import { teamValueText } from "../../src/social/teamValueRange";
import { calculateTeamValue } from "../../src/types/Team";
import { type Say } from "./log";
import { type Send, sender } from "./sender";

const CHECK_MS = 1000;
const WAIT_AS_GUEST_MS = 20 * 60_000;
const LOBBY_LOAD_MS = 30_000;

type Outcome = "started" | "left";

interface Guest {
  uid: string;
  say: Say;
  send: Send;
  noTeamFor: string;
}

async function pickTeam(guest: Guest, lobby: LobbyDoc): Promise<void> {
  const gameType = lobbyGameType(lobby);
  const team = houseBotTeam({ gameType, teamValue: lobby.settings.teamValue, random: Math.random });
  if (!team) {
    guest.noTeamFor = JSON.stringify(lobby.settings);
    guest.say(`no computer team plays ${gameType} at ${teamValueText(lobby.settings.teamValue)}`);
    if (lobby.players[guest.uid]?.ready) await setReady(lobby.code, guest.uid, false);
    return;
  }
  guest.say(`picking ${team.name} (${team.rosterName}, ${String(calculateTeamValue(team) / 1000)}k)`);
  await selectTeam(lobby.code, guest.uid, team);
}

function chooseTeam(guest: Guest, lobby: LobbyDoc): void {
  const mine = lobby.players[guest.uid]?.team;
  const settings = JSON.stringify(lobby.settings);
  if (lobby.competitionContext || guest.noTeamFor === settings) return;
  if (mine && teamFitsLobby(mine, lobby)) return;
  guest.send(`team for ${settings}`, () => pickTeam(guest, lobby));
}

function readyUp(guest: Guest, lobby: LobbyDoc): void {
  const me = lobby.players[guest.uid];
  if (!me?.team || me.ready || !teamFitsLobby(me.team, lobby)) return;
  guest.send("ready", () => setReady(lobby.code, guest.uid, true));
}

function shareSeed(guest: Guest, lobby: LobbyDoc): void {
  const commits = lobby.seedCommits ?? {};
  if (!commits[guest.uid]) {
    guest.send("seed commit", () => commitSeed(lobby.code, guest.uid));
    return;
  }
  if (commits[lobby.hostUid] && !lobby.seedReveals?.[guest.uid])
    guest.send("seed reveal", () => revealSeed(lobby.code, guest.uid));
}

function tend(guest: Guest, lobby: LobbyDoc): Outcome | null {
  if (lobby.status === "active") return "started";
  if (lobby.status !== "lobby" || lobby.guestUid !== guest.uid) return "left";
  chooseTeam(guest, lobby);
  readyUp(guest, lobby);
  shareSeed(guest, lobby);
  return null;
}

export async function sitInLobby({ code, uid, say }: { code: string; uid: string; say: Say }): Promise<Outcome> {
  const guest: Guest = { uid, say, send: sender({ say, label: `lobby ${code}` }), noTeamFor: "" };
  const seat: { lobby: LobbyDoc | "closed" | null } = { lobby: null };
  const stop = subscribeLobby(code, (next) => {
    seat.lobby = next;
  });
  const since = Date.now();
  try {
    for (;;) {
      const lobby = seat.lobby;
      if (lobby === "closed") return "left";
      const outcome = lobby ? tend(guest, lobby) : null;
      if (outcome) return outcome;
      if (!lobby && Date.now() - since > LOBBY_LOAD_MS) {
        say(`lobby ${code} never loaded`);
        return "left";
      }
      if (Date.now() - since > WAIT_AS_GUEST_MS) {
        say("the host never started; leaving the seat");
        await leaveGuestSeat(code, uid);
        return "left";
      }
      await sleep(CHECK_MS);
    }
  } finally {
    stop();
  }
}

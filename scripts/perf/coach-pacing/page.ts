import { loadRustModule, readHostCommand, readRivalChoice, type RustRival } from "../../../src/boundary/rustHost";
import { getActiveOnlineMatch } from "../../../src/network/OnlineMatch";
import { ownsDecision } from "../../../src/rust/ownership";
import type { RustMatch } from "../../../src/rust/RustMatch";
import { GamePhase } from "../../../src/types/GameState";
import type { PacingEvent } from "./protocol";

declare global {
  var __pacing: { events: PacingEvent[]; computer: string } | undefined;
}

function record(event: PacingEvent) {
  globalThis.__pacing?.events.push(event);
}

function turnOf(match: RustMatch): string {
  const { turn } = match.mirror.state;
  return `${turn.isHalf2 ? "2" : "1"}:${String(turn.turnNumber)}:${turn.teamId}`;
}

function watchCommands(match: RustMatch, computerId: string): void {
  const { host, mirror } = match;
  const execute = host.execute.bind(host);
  let next = 0;
  host.execute = (command) => {
    const id = next++;
    const { type } = readHostCommand(command);
    const computer = ownsDecision(mirror, computerId);
    record({ kind: "command", t: Date.now(), id, type, computer, turn: turnOf(match) });
    const answer = execute(command);
    record({ kind: "resolved", t: Date.now(), id });
    void host.settled(mirror.pending?.type === "follow-up").then(() => {
      record({ kind: "settled", t: Date.now(), id });
    });
    return answer;
  };
}

async function playHome(match: RustMatch, rival: RustRival) {
  const session = getActiveOnlineMatch();
  if (!session?.mayAct()) return;
  const { host } = match;
  await host.settled(match.mirror.pending?.type === "follow-up");
  if (!session.mayAct()) return;
  rival.resync(host.onlineState());
  const text = rival.choose();
  if (!text) return;
  const { teamId, label, commands } = readRivalChoice(text);
  if (teamId !== session.myTeamId) return;
  record({ kind: "choice", t: Date.now(), label, computer: false });
  for (const command of commands) {
    if (!session.mayAct()) break;
    const result = await session.run(command);
    if (!result.ok) break;
    rival.takeAccepted();
    await host.caughtUp();
  }
}

async function install() {
  const match = globalThis.__rustMatch;
  if (!match) throw new Error("No computer match on this page");
  const computer = match.teams.find(({ name }) => name === globalThis.__pacing?.computer);
  if (!computer) throw new Error("The requested computer team is missing");
  watchCommands(match, computer.id);
  const { Rival } = await loadRustModule();
  const { kind, text } = match.opening;
  const rival = Rival[kind](text, "standard", 7);
  const turn = async () => {
    if (match !== globalThis.__rustMatch || match.mirror.state.phase === GamePhase.GAME_OVER) {
      rival.free();
      return;
    }
    await playHome(match, rival);
    setTimeout(() => { void turn(); }, 100);
  };
  await turn();
}

void install();

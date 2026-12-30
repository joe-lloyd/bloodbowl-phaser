import { readOnlineState, type RustHosts } from "../boundary/rustHost";
import type { LockstepEngine } from "../network/LockstepSession";
import { executeOn } from "./RustGameService";
import { RustMatch } from "./RustMatch";
import type { HostEventBus } from "./HostEventBus";
import { lobbyGameType } from "../firebase/lobby";
import { createOnlineMatch, type CreateMatchOptions } from "../network/OnlineMatch";

function lockstepEngine(match: RustMatch): LockstepEngine {
  const { host, mirror } = match;
  const captureOnline = () => readOnlineState(host.onlineState());
  return {
    ctx: { gameService: mirror.service },
    isSuspended: () => host.isSuspended(),
    isAtRest: () => host.isAtRest(),
    pendingDecision: () => mirror.pending,
    checksum: () => host.checksum(),
    captureOnline,
    snapshot: () => captureOnline().snapshot,
    async execute(command) {
      const response = executeOn(host, mirror, command);
      await host.caughtUp();
      return Object.assign(response, { pendingDecision: mirror.pending });
    },
    async restoreOnline(position) {
      host.resync(JSON.stringify(position));
      await host.caughtUp();
    },
    async withoutPacing(work) {
      host.setPaced(false);
      try {
        return await work();
      } finally {
        host.setPaced(true);
      }
    },
  };
}

export function createRustOnlineMatch(
  options: CreateMatchOptions & { eventBus: HostEventBus },
  hosts: RustHosts
) {
  const { lobby, eventBus, seed } = options;
  let board: RustMatch | undefined;
  const match = createOnlineMatch({
    ...options,
    openBoard(opening) {
      const start = {
        ...opening, seed,
        gameType: lobbyGameType(lobby),
        venue: lobby.settings.venue,
        progressionEnabled: lobby.settings.progressionEnabled,
        competitionContext: lobby.competitionContext,
      };
      const opened = new RustMatch({ start, eventBus, hosts });
      board = opened;
      return { engine: lockstepEngine(opened), close: () => { opened.close(); } };
    },
  });
  return { match, board };
}

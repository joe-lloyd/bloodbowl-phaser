import { doc, onSnapshot, setDoc } from "firebase/firestore";
import { readLobby, readPresence } from "../boundary/firebaseLobby";
import { OWN_SLOW_MS, type LinkState, type OwnLink } from "./connection";
import { getDb } from "./config";
import type { LobbyDoc } from "./lobby";

const HEARTBEAT_MS = 6000;
const REPORT_MS = 1000;

const presenceRef = (code: string, uid: string) => doc(getDb(), "games", code, "presence", uid);

export async function markPresent(code: string, uid: string): Promise<number> {
  const at = Date.now();
  await setDoc(presenceRef(code, uid), { lastSeen: at });
  return at;
}

const browserOffline = () => "onLine" in navigator && !navigator.onLine;

function onBrowserLink(listener: () => void): () => void {
  if (typeof window === "undefined") return () => undefined;
  addEventListener("online", listener);
  addEventListener("offline", listener);
  return () => {
    removeEventListener("online", listener);
    removeEventListener("offline", listener);
  };
}

const otherCoach = (lobby: LobbyDoc, uid: string) =>
  uid === lobby.hostUid ? lobby.guestUid : lobby.hostUid;

function withLastSeen(lobby: LobbyDoc, uid: string, at: number): LobbyDoc {
  const player = lobby.players[uid];
  if (!player) return lobby;
  const lastSeen = Math.max(at, player.lastSeen ?? 0);
  return { ...lobby, players: { ...lobby.players, [uid]: { ...player, lastSeen } } };
}

interface MatchWatchOptions {
  code: string;
  uid: string;
  onLobby: (lobby: LobbyDoc | null) => void;
  onLink?: (link: OwnLink) => void;
}

class MatchWatch {
  private lobby: LobbyDoc | null = null;
  private otherUid: string | null = null;
  private otherSeen = 0;
  private stopOther: (() => void) | undefined;
  private serverReached = false;
  private fromCache = false;
  private unconfirmed: number[] = [];
  private confirmedSeen: number | null = null;
  private reported: OwnLink | null = null;
  private readonly stops: (() => void)[];
  private readonly options: MatchWatchOptions;

  constructor(options: MatchWatchOptions) {
    this.options = options;
    const beating = setInterval(this.beat, HEARTBEAT_MS);
    const reporting = setInterval(this.report, REPORT_MS);
    this.stops = [
      onBrowserLink(this.report),
      this.followLobby(),
      () => { this.stopOther?.(); },
      () => { clearInterval(beating); clearInterval(reporting); },
    ];
    this.beat();
    this.report();
  }

  readonly stop = (): void => {
    for (const stop of this.stops) stop();
  };

  private followLobby(): () => void {
    const { code } = this.options;
    return onSnapshot(doc(getDb(), "games", code), { includeMetadataChanges: true }, (snapshot) => {
      this.fromCache = snapshot.metadata.fromCache;
      if (!this.fromCache) this.serverReached = true;
      this.report();
      if (!snapshot.exists() && this.fromCache) return;
      this.lobby = snapshot.exists() ? readLobby(snapshot.data()) : null;
      this.followOther();
      this.publish();
    });
  }

  private followOther(): void {
    const { code, uid } = this.options;
    const otherUid = this.lobby && otherCoach(this.lobby, uid);
    if (!otherUid || otherUid === this.otherUid) return;
    this.stopOther?.();
    this.otherUid = otherUid;
    this.otherSeen = 0;
    this.stopOther = onSnapshot(
      presenceRef(code, otherUid),
      (snapshot) => {
        const seen = readPresence(snapshot.data());
        if (seen === undefined) return;
        this.otherSeen = seen;
        this.publish();
      },
      (error) => {
        console.warn("[Online] could not follow the other coach", error);
      }
    );
  }

  private publish(): void {
    const { lobby, otherUid, otherSeen } = this;
    this.options.onLobby(lobby && otherUid && otherSeen > 0 ? withLastSeen(lobby, otherUid, otherSeen) : lobby);
  }

  private readonly beat = (): void => {
    const { code, uid } = this.options;
    this.unconfirmed.push(Date.now());
    markPresent(code, uid)
      .then((at) => {
        this.unconfirmed = this.unconfirmed.filter((sent) => sent > at);
        this.confirmedSeen = Math.max(at, this.confirmedSeen ?? 0);
        this.report();
      })
      .catch(() => undefined);
  };

  private linkState(): LinkState {
    if (browserOffline() || (this.serverReached && this.fromCache)) return "offline";
    const [oldest] = this.unconfirmed;
    return oldest !== undefined && Date.now() - oldest > OWN_SLOW_MS ? "slow" : "online";
  }

  private readonly report = (): void => {
    const state = this.linkState();
    const { confirmedSeen, reported } = this;
    if (reported?.state === state && reported.confirmedSeen === confirmedSeen) return;
    this.reported = { state, confirmedSeen };
    this.options.onLink?.(this.reported);
  };
}

export function watchMatch(options: MatchWatchOptions): () => void {
  return new MatchWatch(options).stop;
}

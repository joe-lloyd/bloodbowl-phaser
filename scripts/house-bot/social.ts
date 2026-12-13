import { setTimeout as sleep } from "node:timers/promises";
import type { Friendship, Invite, LobbyInvite } from "../../src/boundary/social";
import { resolveCoachName, touchPresence } from "../../src/firebase/coaches";
import { acceptFriend, subscribeFriendships } from "../../src/firebase/friends";
import { acceptLobbyInvite, dismissInvite, subscribeInvites } from "../../src/firebase/invites";
import { fetchLobby, getActiveMatchCode } from "../../src/firebase/lobby";
import { friendLink, inviteId, inviteIsFresh, PRESENCE_INTERVAL_MS } from "../../src/social/friends";
import { reason, type Say } from "./log";

const INVITE_CHECK_MS = 2000;

export interface Seat {
  code: string;
  playing: boolean;
}

interface Social {
  uid: string;
  say: Say;
  invites: Invite[];
  tried: Set<string>;
}

export interface Follower {
  social: Social;
  stop(): void;
}

function acceptRequests(social: Social, asked: Set<string>, friendships: Friendship[]): void {
  for (const friendship of friendships) {
    const link = friendLink(friendship, social.uid);
    if (link.kind !== "incoming" || asked.has(link.key)) continue;
    asked.add(link.key);
    void resolveCoachName(link.uid).then((name) => {
      social.say(`accepting a friend request from ${name}`);
    });
    acceptFriend(link.key).catch((error: unknown) => {
      asked.delete(link.key);
      social.say(`could not accept a friend request: ${reason(error)}`);
    });
  }
}

export function followSocial({ uid, say }: { uid: string; say: Say }): Follower {
  const social: Social = { uid, say, invites: [], tried: new Set() };
  const asked = new Set<string>();
  const stops = [
    subscribeFriendships(uid, (friendships) => {
      acceptRequests(social, asked, friendships);
    }),
    subscribeInvites(uid, (invites) => {
      social.invites = invites;
    }),
  ];
  const presence = setInterval(() => {
    touchPresence(uid).catch((error: unknown) => {
      say(`could not mark the bot online: ${reason(error)}`);
    });
  }, PRESENCE_INTERVAL_MS);
  return {
    social,
    stop() {
      clearInterval(presence);
      for (const stop of stops) stop();
    },
  };
}

function attemptKey(invite: LobbyInvite): string {
  return `${inviteId(invite)}:${invite.code}:${String(invite.createdAt)}`;
}

function nextInvite(social: Social): LobbyInvite | undefined {
  const now = Date.now();
  for (const invite of social.invites) {
    if (invite.kind !== "match" || !inviteIsFresh(invite, now)) continue;
    if (!social.tried.has(attemptKey(invite))) return invite;
  }
  return undefined;
}

async function join(social: Social, invite: LobbyInvite): Promise<string | null> {
  social.tried.add(attemptKey(invite));
  social.say(`joining lobby ${invite.code}, invited by ${invite.fromUid}`);
  try {
    return await acceptLobbyInvite(invite);
  } catch (error) {
    social.say(`could not join lobby ${invite.code}: ${reason(error)}`);
    await dismissInvite(invite).catch(() => undefined);
    return null;
  }
}

export async function joinNextInvite(social: Social, until: number): Promise<string | null> {
  while (Date.now() < until) {
    const invite = nextInvite(social);
    const code = invite ? await join(social, invite) : null;
    if (code) return code;
    if (!invite) await sleep(INVITE_CHECK_MS);
  }
  return null;
}

export async function currentSeat(uid: string): Promise<Seat | null> {
  const code = await getActiveMatchCode(uid);
  const lobby = code ? await fetchLobby(code) : null;
  if (!lobby) return null;
  if (lobby.status === "active") return { code: lobby.code, playing: true };
  if (lobby.status === "lobby" && lobby.guestUid === uid) return { code: lobby.code, playing: false };
  return null;
}

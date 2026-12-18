import { useEffect, useMemo, useState } from "react";
import type { CoachProfile, Friendship, Invite } from "../../boundary/social";
import {
  displayName,
  ensureCoachProfile,
  subscribeCoachProfile,
  touchPresence,
} from "../../firebase/coaches";
import { subscribeFriendships } from "../../firebase/friends";
import { subscribeInvites } from "../../firebase/invites";
import {
  type FriendLink,
  friendLink,
  inviteIsFresh,
  PRESENCE_INTERVAL_MS,
} from "../../social/friends";
import { KeptSnapshots } from "./keptData";

export interface FriendRow extends FriendLink {
  name: string;
  lastSeen: number | undefined;
}

export interface InviteRow {
  invite: Invite;
  fromName: string;
}

interface Owned<Value> {
  owner: string;
  value: Value;
}

interface Feed<Value> {
  subscribe: (uid: string, onChange: (value: Value) => void) => () => void;
  kept: KeptSnapshots<string, Value>;
}

const FRIENDSHIPS: Feed<Friendship[]> = {
  subscribe: subscribeFriendships,
  kept: new KeptSnapshots(),
};

const INVITES: Feed<Invite[]> = {
  subscribe: subscribeInvites,
  kept: new KeptSnapshots(),
};

const PROFILES = new KeptSnapshots<string, CoachProfile | null>();

function useOwnedSubscription<Value>(
  uid: string | null,
  feed: Feed<Value>
): Value | null {
  const [state, setState] = useState<Owned<Value> | null>(null);
  useEffect(() => {
    if (!uid) return;
    return feed.subscribe(uid, (value) => {
      feed.kept.keep(uid, value);
      setState({ owner: uid, value });
    });
  }, [uid, feed]);
  if (!uid) return null;
  return state?.owner === uid ? state.value : feed.kept.read(uid) ?? null;
}

export function useNow(intervalMs: number): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => {
      setNow(Date.now());
    }, intervalMs);
    return () => {
      clearInterval(id);
    };
  }, [intervalMs]);
  return now;
}

export function useCoachProfiles(
  uids: readonly string[]
): ReadonlyMap<string, CoachProfile> {
  const [profiles, setProfiles] = useState<ReadonlyMap<string, CoachProfile>>(
    new Map()
  );
  const watched = [...new Set(uids)]
    .sort((a, b) => a.localeCompare(b))
    .join(",");
  useEffect(() => {
    if (!watched) return;
    const stops = watched
      .split(",")
      .map((uid) => followProfile(uid, setProfiles));
    return () => {
      for (const stop of stops) {
        stop();
      }
    };
  }, [watched]);
  return useMemo(() => withKeptProfiles(profiles, watched), [profiles, watched]);
}

function withKeptProfiles(
  live: ReadonlyMap<string, CoachProfile>,
  watched: string
): ReadonlyMap<string, CoachProfile> {
  const kept = watched
    .split(",")
    .filter((uid) => uid && !live.has(uid))
    .flatMap((uid) => {
      const profile = PROFILES.read(uid);
      return profile ? [[uid, profile] as const] : [];
    });
  return kept.length === 0 ? live : new Map([...live, ...kept]);
}

function followProfile(
  uid: string,
  setProfiles: (
    change: (
      current: ReadonlyMap<string, CoachProfile>
    ) => ReadonlyMap<string, CoachProfile>
  ) => void
): () => void {
  return subscribeCoachProfile(uid, (profile) => {
    PROFILES.keep(uid, profile);
    setProfiles((current) => {
      const next = new Map(current);
      if (profile) next.set(uid, profile);
      else next.delete(uid);
      return next;
    });
  });
}

const NO_FRIENDSHIPS: Friendship[] = [];
const NO_INVITES: Invite[] = [];

export function useFriends(uid: string | null): FriendRow[] {
  const friendships = useOwnedSubscription(uid, FRIENDSHIPS) ?? NO_FRIENDSHIPS;
  const links = useMemo(
    () =>
      uid ? friendships.map((friendship) => friendLink(friendship, uid)) : [],
    [friendships, uid]
  );
  const profiles = useCoachProfiles(links.map((link) => link.uid));
  return links.map((link) => ({
    ...link,
    name: displayName(profiles.get(link.uid)),
    lastSeen: profiles.get(link.uid)?.lastSeen,
  }));
}

export function useInvites(uid: string | null): InviteRow[] {
  const invites = useOwnedSubscription(uid, INVITES) ?? NO_INVITES;
  const now = useNow(60_000);
  const fresh = invites.filter((invite) => inviteIsFresh(invite, now));
  const profiles = useCoachProfiles(fresh.map((invite) => invite.fromUid));
  return fresh.map((invite) => ({
    invite,
    fromName: displayName(profiles.get(invite.fromUid)),
  }));
}

function warnPresence(error: unknown): void {
  console.warn("[presence] could not update", error);
}

const ACTIVITY_EVENTS = ["pointerdown", "keydown", "wheel"] as const;

function watchActivity() {
  let active = false;
  const mark = () => {
    active = true;
  };
  for (const name of ACTIVITY_EVENTS) {
    addEventListener(name, mark, { capture: true, passive: true });
  }
  return {
    mark,
    take: () => {
      const was = active;
      active = false;
      return was;
    },
    stop: () => {
      for (const name of ACTIVITY_EVENTS) {
        removeEventListener(name, mark, { capture: true });
      }
    },
  };
}

export function useCoachPresence(uid: string | null): void {
  useEffect(() => {
    if (!uid) return;
    let profileReady = false;
    const activity = watchActivity();
    const sync = async () => {
      if (profileReady) {
        if (activity.take()) await touchPresence(uid);
        return;
      }
      await ensureCoachProfile(uid);
      profileReady = true;
    };
    const beat = () => {
      if (document.visibilityState === "visible") sync().catch(warnPresence);
    };
    const returned = () => {
      if (document.visibilityState === "visible") activity.mark();
      beat();
    };
    sync().catch(warnPresence);
    const id = setInterval(beat, PRESENCE_INTERVAL_MS);
    document.addEventListener("visibilitychange", returned);
    return () => {
      clearInterval(id);
      activity.stop();
      document.removeEventListener("visibilitychange", returned);
    };
  }, [uid]);
}

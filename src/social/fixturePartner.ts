import {
  type FixturePartner,
  readFixturePartner,
  writeFixturePartner,
} from "../boundary/fixturePartner";
import type { Invite, LobbyInvite } from "../boundary/social";
import type { LobbyDoc } from "../firebase/lobby";

const KEPT_FOR_MS = 12 * 60 * 60_000;

type FixtureLobby = Pick<LobbyDoc, "hostUid" | "guestUid" | "players" | "competitionContext">;

function partnerFrom(lobby: FixtureLobby, uid: string, now: number): FixturePartner | null {
  const context = lobby.competitionContext;
  const { hostUid, guestUid } = lobby;
  if (!context || !guestUid || (uid !== hostUid && uid !== guestUid)) return null;
  const other = uid === hostUid ? guestUid : hostUid;
  return {
    competitionId: context.competitionId,
    uid: other,
    name: lobby.players[other]?.displayName ?? "The other coach",
    waits: uid === guestUid,
    since: now,
  };
}

export function rememberFixturePartner(lobby: FixtureLobby, uid: string, now = Date.now()): void {
  const partner = partnerFrom(lobby, uid, now);
  if (partner) writeFixturePartner(uid, partner);
}

export function fixturePartner(uid: string, competitionId: string, now = Date.now()): FixturePartner | null {
  const partner = readFixturePartner(uid);
  if (partner?.competitionId !== competitionId) return null;
  return now - partner.since < KEPT_FOR_MS ? partner : null;
}

export function forgetFixturePartner(uid: string): void {
  writeFixturePartner(uid, null);
}

export function partnerInvite(invites: readonly Invite[], partner: FixturePartner): LobbyInvite | undefined {
  return invites.find(
    (invite): invite is LobbyInvite =>
      (invite.kind === "match" ||
        (invite.kind === "fixture" && invite.competitionId === partner.competitionId)) &&
      invite.fromUid === partner.uid &&
      invite.createdAt >= partner.since
  );
}

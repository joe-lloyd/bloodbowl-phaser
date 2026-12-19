import type { CompetitionContext } from "../../../competition/types";
import {
  fetchLobby,
  getActiveMatchCode,
  leaveGuestSeat,
  type LobbyDoc,
  type LobbySettings,
  setLobbyListed,
  updateSettings,
} from "../../../firebase/lobby";
import type { GameType } from "../../../game/variants/gameTypes";
import type { Venue } from "../../../game/variants/pitchLayouts";
import { sendMatchInvite } from "../../../firebase/invites";
import { fixturePartner } from "../../../social/fixturePartner";
import type { HostedFixture } from "../competition/useFixtureLaunch";

export interface LobbyPitch {
  gameType: GameType;
  venue?: Venue;
}

export async function setLobbyPitch(
  code: string,
  pitch: LobbyPitch
): Promise<void> {
  const lobby = await fetchLobby(code);
  if (!lobby) return;
  const settings: LobbySettings = { ...lobby.settings, ...pitch };
  if (!pitch.venue) delete settings.venue;
  await updateSettings(code, settings);
}

function sameFixture(
  held: CompetitionContext | undefined,
  wanted: CompetitionContext | undefined
): boolean {
  if (!held || !wanted) return held === wanted;
  return (
    held.competitionType === wanted.competitionType &&
    held.competitionId === wanted.competitionId &&
    held.fixtureId === wanted.fixtureId
  );
}

function reusableLobby(
  lobby: LobbyDoc,
  { uid, fixture }: { uid: string; fixture: HostedFixture | undefined }
): boolean {
  return (
    lobby.status === "lobby" &&
    lobby.hostUid === uid &&
    sameFixture(lobby.competitionContext, fixture?.context)
  );
}

export async function currentLobby(
  uid: string,
  fixture: HostedFixture | undefined
): Promise<{ code: string; playing: boolean } | null> {
  const existing = await getActiveMatchCode(uid);
  const doc = existing ? await fetchLobby(existing) : null;
  if (!doc) return null;
  if (doc.status === "active") return { code: doc.code, playing: true };
  if (reusableLobby(doc, { uid, fixture })) return { code: doc.code, playing: false };
  if (doc.status !== "lobby" || doc.guestUid !== uid) return null;
  const status = await leaveGuestSeat(doc.code, uid);
  return status === "active" ? { code: doc.code, playing: true } : null;
}

export async function vacateWhenGuestLeaves(lobby: LobbyDoc, uid: string): Promise<void> {
  if (lobby.guestUid !== uid || lobby.status !== "lobby") return;
  await leaveGuestSeat(lobby.code, uid);
}

export function unlistWhenHostLeaves(lobby: LobbyDoc, uid: string): void {
  if (lobby.hostUid !== uid || lobby.listed !== true) return;
  setLobbyListed(lobby, false).catch((error: unknown) => {
    console.warn("[open lobby] could not unlist the lobby on leave", error);
  });
}

export async function invitePartner(code: string, uid: string, fixture: HostedFixture): Promise<void> {
  const partner = fixturePartner(uid, fixture.context.competitionId);
  if (!partner || fixture.reservedFor) return;
  await sendMatchInvite({ fromUid: uid, toUid: partner.uid, code }).catch((error: unknown) => {
    console.warn("[lobby] could not invite the coach from the last game", error);
  });
}

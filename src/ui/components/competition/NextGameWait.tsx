import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import type { FixturePartner } from "../../../boundary/fixturePartner";
import type { LobbyInvite } from "../../../boundary/social";
import type { CompetitionDoc } from "../../../competition/types";
import { acceptLobbyInvite } from "../../../firebase/invites";
import { fetchLobby } from "../../../firebase/lobby";
import {
  fixturePartner,
  forgetFixturePartner,
  partnerInvite,
} from "../../../social/fixturePartner";
import { errorText } from "../../errorText";
import { useInvites } from "../../hooks/useSocial";
import { HudButton, Notice } from "../componentWarehouse/HudKit";

interface WaitProps {
  competition: CompetitionDoc;
  uid: string | undefined;
  now: number;
  onError: (error: string | null) => void;
}

async function joinNextGame(invite: LobbyInvite, competitionId: string): Promise<string | null> {
  if (invite.kind === "match") {
    const lobby = await fetchLobby(invite.code);
    if (lobby?.competitionContext?.competitionId !== competitionId) return null;
  }
  return acceptLobbyInvite(invite);
}

function useWaitingPartner({ competition, uid, now }: WaitProps) {
  const [stopped, setStopped] = useState(false);
  const partner =
    uid && !stopped && competition.status === "active"
      ? fixturePartner(uid, competition.id, now)
      : null;
  const stop = () => {
    if (uid) forgetFixturePartner(uid);
    setStopped(true);
  };
  return { waiting: partner?.waits ? partner : null, stop };
}

function useFollowInvite(waiting: FixturePartner | null, { competition, uid, onError }: WaitProps) {
  const navigate = useNavigate();
  const invites = useInvites(waiting && uid ? uid : null);
  const invite = waiting ? partnerInvite(invites.map((row) => row.invite), waiting) : undefined;
  const tried = useRef(new Set<string>());

  useEffect(() => {
    if (!invite || tried.current.has(invite.code)) return;
    tried.current.add(invite.code);
    joinNextGame(invite, competition.id)
      .then((code) => {
        if (code) void navigate(`/online/lobby/${code}`);
      })
      .catch((reason: unknown) => {
        onError(errorText(reason));
      });
  }, [invite, competition.id, navigate, onError]);
}

export function NextGameWait(props: WaitProps) {
  const { waiting, stop } = useWaitingPartner(props);
  useFollowInvite(waiting, props);
  if (!waiting) return null;
  return (
    <Notice tone="info" role="status" className="mb-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span>Waiting for {waiting.name} to open the next game.</span>
        <HudButton size="sm" variant="ghost" onClick={stop}>
          Stop waiting
        </HudButton>
      </div>
    </Notice>
  );
}

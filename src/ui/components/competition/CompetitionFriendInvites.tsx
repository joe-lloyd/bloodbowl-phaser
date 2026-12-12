import { type ReactNode, useState } from "react";
import {
  type CompetitionDoc,
  competitionPath,
} from "../../../competition/types";
import { sendCompetitionInvite } from "../../../firebase/invites";
import { useFriends } from "../../hooks/useSocial";
import { HudButton, Panel } from "../componentWarehouse/HudKit";
import { FriendInviteList } from "../social/LobbyFriends";

function shareLink(competition: CompetitionDoc): string {
  return `${location.origin}${competitionPath({
    competitionType: competition.type,
    competitionId: competition.id,
  })}`;
}

function CopyLink({ competition }: { competition: CompetitionDoc }) {
  const [state, setState] = useState<"idle" | "copied" | "manual">("idle");
  const link = shareLink(competition);
  async function copy() {
    try {
      await navigator.clipboard.writeText(link);
      setState("copied");
    } catch {
      setState("manual");
    }
  }
  return (
    <>
      <HudButton onClick={() => void copy()}>
        {state === "copied" ? "Link copied" : "Copy sign-up link"}
      </HudButton>
      {state === "manual" && (
        <label>
          Copy this link to share it
          <input className="hud-field" readOnly value={link} onFocus={(event) => { event.target.select(); }} />
        </label>
      )}
    </>
  );
}

export function CompetitionFriendInvites({
  competition,
  uid,
  children,
}: {
  competition: CompetitionDoc;
  uid: string;
  children: ReactNode;
}) {
  const friends = useFriends(uid).filter(
    (row) =>
      row.kind === "friend" && !competition.participantUids.includes(row.uid)
  );
  return (
    <Panel as="section" className="mn-signup-pane">
      <h2>Invite coaches</h2>
      <CopyLink competition={competition} />
      {children}
      {friends.length > 0 && (
        <FriendInviteList
          friends={friends}
          send={(friend) =>
            sendCompetitionInvite({ fromUid: uid, toUid: friend.uid, competition })
          }
        />
      )}
    </Panel>
  );
}

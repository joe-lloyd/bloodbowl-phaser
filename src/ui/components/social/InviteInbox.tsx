import { useState } from "react";
import { CoachAvatar } from "../menu/CoachAvatar";
import { useNavigate } from "react-router-dom";
import type { Invite, LobbyInvite } from "../../../boundary/social";
import { competitionPath } from "../../../competition/types";
import { acceptLobbyInvite, dismissInvite } from "../../../firebase/invites";
import { inviteId } from "../../../social/friends";
import { errorText } from "../../errorText";
import { useInvites } from "../../hooks/useSocial";
import { cx, HudButton, Notice, Panel } from "../componentWarehouse/HudKit";
import "./invitations.css";

type Layout = "cards" | "panel";

interface InviteText {
  label?: string;
  line: string;
  accept: string;
}

function inviteText(invite: Invite, layout: Layout): InviteText {
  switch (invite.kind) {
    case "match":
      return {
        line: layout === "panel" ? "Match invitation" : "invited you to a match",
        accept: "Join",
      };
    case "fixture":
      return {
        label: invite.competitionName,
        line: layout === "panel" ? "Waiting in the lobby" : "is waiting in your fixture lobby",
        accept: "Join",
      };
    case "competition":
      return {
        line: layout === "panel" ? invite.competitionName : `invited you to ${invite.competitionName}`,
        accept: "View",
      };
  }
}

function useInviteActions(onAccept: ((invite: LobbyInvite) => void) | undefined) {
  const navigate = useNavigate();
  const [error, setError] = useState<string | null>(null);
  const [joining, setJoining] = useState(false);

  const join = async (invite: LobbyInvite) => {
    setJoining(true);
    setError(null);
    try {
      void navigate(`/online/lobby/${await acceptLobbyInvite(invite)}`);
    } catch (reason) {
      setError(errorText(reason));
      setJoining(false);
    }
  };

  const accept = (invite: Invite) => {
    if (invite.kind !== "competition") {
      if (onAccept) onAccept(invite);
      else void join(invite);
      return;
    }
    void navigate(
      competitionPath({
        competitionType: invite.competitionType,
        competitionId: invite.competitionId,
      })
    );
  };

  const decline = (invite: Invite) => {
    dismissInvite(invite).catch((reason: unknown) => {
      setError(errorText(reason));
    });
  };

  return { accept, decline, joining, error };
}

export function InviteInbox({
  uid,
  className,
  layout = "cards",
  busy = false,
  onAccept,
}: {
  uid: string;
  className?: string;
  layout?: Layout;
  busy?: boolean;
  onAccept?: (invite: LobbyInvite) => void;
}) {
  const invites = useInviteActions(onAccept);
  const rows = useInvites(uid);
  if (rows.length === 0 && !invites.error) return null;
  return (
    <section
      className={cx("flex w-full flex-col gap-3", layout === "panel" && "hud-slab mn-invitations", className)}
      aria-label="Invitations"
    >
      {layout === "panel" && <h2>Invitations</h2>}
      {rows.map((row) => (
        <InviteCard
          key={inviteId(row.invite)}
          kind={row.invite.kind}
          fromName={row.fromName}
          text={inviteText(row.invite, layout)}
          busy={busy || invites.joining}
          onAccept={() => {
            invites.accept(row.invite);
          }}
          onDecline={() => {
            invites.decline(row.invite);
          }}
        />
      ))}
      {invites.error && (
        <Notice tone="bad" role="alert">
          {invites.error}
        </Notice>
      )}
    </section>
  );
}

function InviteCard({
  fromName,
  kind,
  text,
  busy,
  onAccept,
  onDecline,
}: {
  fromName: string;
  kind: Invite["kind"];
  text: InviteText;
  busy: boolean;
  onAccept: () => void;
  onDecline: () => void;
}) {
  return (
    <Panel
      accent="gold"
      className="flex flex-wrap items-center justify-between gap-3 p-4 text-left"
      data-testid={`${kind}-invite`}
    >
      <CoachAvatar name={fromName} />
      <span className="min-w-0 flex-1 break-words leading-tight">
        <strong className="block">{fromName}</strong>
        <span className="text-hud-sm text-hud-dim">{text.line}</span>
        {text.label && (
          <span className="block text-hud-sm text-hud-dim">{text.label}</span>
        )}
      </span>
      <span className="flex flex-wrap gap-2">
        <HudButton variant="primary" disabled={busy} onClick={onAccept}>
          {text.accept}
        </HudButton>
        <HudButton variant="ghost" disabled={busy} onClick={onDecline}>
          Decline
        </HudButton>
      </span>
    </Panel>
  );
}

import { useEffect, useRef, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { isOnline } from "../../../social/friends";
import { useFriends, useInvites, useNow } from "../../hooks/useSocial";
import { Badge } from "./Badge";
import { CoachAvatar } from "./CoachAvatar";

export function InviteBadge({ uid }: { uid: string }) {
  return <Badge count={useInvites(uid).length} label="invites" />;
}

function useFriendCounts(uid: string) {
  const friends = useFriends(uid);
  const now = useNow(60_000);
  return {
    requests: friends.filter((row) => row.kind === "incoming").length,
    online: friends.filter((row) => row.kind === "friend" && isOnline(row.lastSeen, now)).length,
  };
}

function MenuLink({ to, close, children }: {
  to: string;
  close: () => void;
  children: React.ReactNode;
}) {
  const { pathname } = useLocation();
  return (
    <Link to={to} aria-current={pathname === to ? "page" : undefined} onClick={close}>
      {children}
    </Link>
  );
}

export function CoachMenu({ uid, name, current }: { uid: string; name: string; current: boolean }) {
  const { requests, online } = useFriendCounts(uid);
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const away = (event: PointerEvent) => {
      if (event.target instanceof Node && !root.current?.contains(event.target)) setOpen(false);
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("pointerdown", away);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", away);
      document.removeEventListener("keydown", escape);
    };
  }, [open]);
  const close = () => {
    setOpen(false);
  };
  return (
    <div ref={root} className="mn-coach">
      <button
        type="button"
        className="mn-top-coach"
        aria-expanded={open}
        aria-controls="menu-coach"
        aria-label={requests > 0 ? `Coach menu, friend requests: ${String(requests)}` : "Coach menu"}
        data-current={current || undefined}
        onClick={() => {
          setOpen(!open);
        }}
      >
        <CoachAvatar name={name} />
        <span className="mn-coach-name">{name}</span>
        <Badge count={requests} label="friend requests" />
      </button>
      {open && (
        <div id="menu-coach" data-pad-popup="" className="mn-coach-menu">
          <MenuLink to="/coach" close={close}>Coach profile</MenuLink>
          <MenuLink to="/friends" close={close}>
            Friends
            {requests > 0 ? (
              <Badge count={requests} label="friend requests" />
            ) : online > 0 && <span className="mn-note">{online} online</span>}
          </MenuLink>
        </div>
      )}
    </div>
  );
}

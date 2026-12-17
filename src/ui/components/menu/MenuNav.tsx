import { Link } from "react-router-dom";
import { isOnline } from "../../../social/friends";
import { useFriends, useInvites, useNow } from "../../hooks/useSocial";
import { type MenuSection, sectionHome, sectionLabel } from "./menuSections";

interface NavProps {
  current: MenuSection;
}

function NavItem({
  section,
  extra,
  ...nav
}: NavProps & {
  section: MenuSection;
  extra?: React.ReactNode;
}) {
  return (
    <Link
      className="mn-nav"
      to={sectionHome(section)}
      aria-current={nav.current === section ? "page" : undefined}
    >
      <span>{sectionLabel(section)}</span>
      {extra}
    </Link>
  );
}

function Badge({ count, label }: { count: number; label: string }) {
  if (count === 0) return null;
  return (
    <span className="mn-badge" aria-label={`${String(count)} ${label}`}>
      {count}
    </span>
  );
}

export function CoachAvatar({ name }: { name: string }) {
  return (
    <span className="mn-avatar" aria-hidden="true">
      {name.slice(0, 1).toUpperCase() || "?"}
    </span>
  );
}

function FriendsExtra({ uid }: { uid: string | null }) {
  const friends = useFriends(uid);
  const now = useNow(60_000);
  const requests = friends.filter((row) => row.kind === "incoming").length;
  if (requests > 0) return <Badge count={requests} label="friend requests" />;
  const online = friends.filter(
    (row) => row.kind === "friend" && isOnline(row.lastSeen, now)
  ).length;
  return online > 0 ? (
    <span className="mn-note">{online} online</span>
  ) : null;
}

export function MenuNav({
  uid,
  ...nav
}: NavProps & { uid: string | null }) {
  const invites = useInvites(uid).length;
  return (
    <nav className="mn-links" aria-label="Main menu">
      <NavItem
        {...nav}
        section="play"
        extra={<Badge count={invites} label="invites" />}
      />
      <NavItem {...nav} section="career" />
      <NavItem {...nav} section="teams" />
      <NavItem {...nav} section="competitions" />
      <NavItem
        {...nav}
        section="friends"
        extra={<FriendsExtra uid={uid} />}
      />
      <NavItem {...nav} section="music" />
    </nav>
  );
}

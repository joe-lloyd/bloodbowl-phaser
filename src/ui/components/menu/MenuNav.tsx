import { lazy, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { Deferred } from "../common/Deferred";
import { type MenuSection, sectionHome, sectionLabel } from "./menuSections";

const InviteBadge = lazy(() => import("./CoachMenu").then((menu) => ({ default: menu.InviteBadge })));

interface NavProps {
  current: MenuSection;
}

function NavItem({
  section,
  extra,
  ...nav
}: NavProps & {
  section: MenuSection;
  extra?: ReactNode;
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

export function MenuNav({
  uid,
  ...nav
}: NavProps & { uid: string | null }) {
  return (
    <nav className="mn-links" aria-label="Main menu">
      <NavItem
        {...nav}
        section="play"
        extra={uid && <Deferred><InviteBadge uid={uid} /></Deferred>}
      />
      <NavItem {...nav} section="teams" />
      <NavItem {...nav} section="competitions" />
      <NavItem {...nav} section="career" />
    </nav>
  );
}

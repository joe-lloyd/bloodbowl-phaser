import { Link, useLocation } from "react-router-dom";
import "./menu.css";

import { type SectionTab } from "./menuSections";

export function SectionTabs({ tabs }: { tabs: readonly SectionTab[] }) {
  const { pathname } = useLocation();
  return (
    <nav className="mn-tabs" aria-label="Section">
      {tabs.map((tab) => (
        <Link
          key={tab.to}
          to={tab.to}
          aria-current={pathname === tab.to ? "page" : undefined}
        >
          {tab.label}
        </Link>
      ))}
    </nav>
  );
}

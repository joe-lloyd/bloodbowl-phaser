import { lazy, useEffect, useRef } from "react";
import { SettingsMenu } from "../hud/SoundToggle";
import { appSound, isListeningPage } from "../../sound/SoundManager";
import { Link, Outlet, useLocation } from "react-router-dom";
import { useAuth } from "../../hooks/useAuth";
import { useCoachProfile } from "../../hooks/useCoachProfile";
import { InsideMenuShell } from "../componentWarehouse/pageFrame";
import { Deferred } from "../common/Deferred";
import { MenuNav } from "./MenuNav";
import { type MenuSection, sectionOf } from "./menuSections";
import { ShellContext } from "./shellContext";
import { SignInGate } from "./SignInGate";
import { type ActiveMatch, useActiveMatch } from "./useActiveMatch";
import "./menu.css";

const CoachMenu = lazy(() => import("./CoachMenu").then((menu) => ({ default: menu.CoachMenu })));
const CompetitionConflicts = lazy(() => import("../competition/CompetitionConflicts"));

function LivePill({ match }: { match: ActiveMatch }) {
  return (
    <Link className="mn-live" to={match.path} data-testid="live-match">
      <span className="mn-dot" aria-hidden="true" />
      <span className="mn-live-word">{match.label}</span>
      <b>{match.code}</b>
    </Link>
  );
}

function TopBar({
  section,
  uid,
  live,
  coachName,
}: {
  section: MenuSection;
  uid: string | null;
  live: ActiveMatch | null;
  coachName: string | null;
}) {
  return (
    <header className="mn-top">
      <Link className="mn-brand" to="/" aria-label="Blood Bowl Sevens home">
        <span className="mn-shield" aria-hidden="true">7</span>
        <span className="mn-brand-name">Blood Bowl</span>
      </Link>
      <MenuNav current={section} uid={uid} />
      <div className="mn-top-right">
        {section !== "music" && <SettingsMenu />}
        {live && <LivePill match={live} />}
        {uid && coachName ? (
          <Deferred>
            <CoachMenu uid={uid} name={coachName} current={section === "coach"} />
          </Deferred>
        ) : (
          <Link
            className="mn-top-coach"
            to="/coach"
            aria-current={section === "coach" ? "page" : undefined}
          >
            <span className="mn-signin">Sign in</span>
          </Link>
        )}
      </div>
    </header>
  );
}

export function MenuShell() {
  const { user } = useAuth();
  const { pathname } = useLocation();
  const coach = useCoachProfile(user);
  const section = sectionOf(pathname);
  const uid = user?.uid ?? null;
  const active = useActiveMatch(uid, pathname);
  const coachName = user ? coach.effectiveName : null;
  const main = useRef<HTMLDivElement>(null);
  useEffect(() => {
    appSound.setScene(isListeningPage(pathname) ? "silent" : "menu");
    if (main.current) main.current.scrollTop = 0;
  }, [pathname]);
  return (
    <div className="mn-shell hud-page">
      <SignInGate>
        <ShellContext.Provider value={{ coach: user ? coach : null, active }}>
          <TopBar
            section={section}
            uid={uid}
            live={active && active.path !== pathname ? active : null}
            coachName={coachName}
          />
          <div
            ref={main}
            className="mn-main hud-scroll"
            data-testid="menu-main"
            data-pad-main=""
          >
            <InsideMenuShell.Provider value>
              {uid && <Deferred><CompetitionConflicts /></Deferred>}
              <Outlet />
            </InsideMenuShell.Provider>
          </div>
        </ShellContext.Provider>
      </SignInGate>
    </div>
  );
}

import { useEffect, useRef } from "react";
import { SoundMenu } from "../hud/SoundToggle";
import { appSound } from "../../sound/SoundManager";
import { Link, Outlet, useLocation } from "react-router-dom";
import { useAuth } from "../../hooks/useAuth";
import { useCoachProfile } from "../../hooks/useCoachProfile";
import { InsideMenuShell } from "../componentWarehouse/pageFrame";
import { BrandMark } from "./BrandMark";
import { CoachAvatar, MenuNav } from "./MenuNav";
import { sectionHome, sectionLabel, sectionOf } from "./menuSections";
import { ShellContext } from "./shellContext";
import { SignInGate } from "./SignInGate";
import { type ActiveMatch, useActiveMatch } from "./useActiveMatch";
import "./menu.css";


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
  crumb,
  crumbTo,
  live,
  coachName,
  onCoach,
}: {
  crumb: string;
  crumbTo: string;
  live: ActiveMatch | null;
  coachName: string | null;
  onCoach: boolean;
}) {
  return (
    <header className="mn-top">
      <Link className="mn-brand" to="/" aria-label="Blood Bowl Sevens home">
        <BrandMark className="mn-brand-full" />
        <span className="mn-brand-mono mn-wordmark" aria-hidden="true">
          B<i>7</i>
        </span>
      </Link>
      <Link className="mn-crumb" to={crumbTo}>
        {crumb}
      </Link>
      <div className="mn-top-right">
        <SoundMenu />
        {live && <LivePill match={live} />}
        <Link
          className="mn-top-coach"
          to="/coach"
          aria-label="Coach profile"
          aria-current={onCoach ? "page" : undefined}
        >
          <CoachAvatar name={coachName ?? ""} />
        </Link>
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
    appSound.setScene("menu");
    if (main.current) main.current.scrollTop = 0;
  }, [pathname]);
  return (
    <SignInGate>
      <ShellContext.Provider value={{ coach: user ? coach : null, active }}>
        <div className="mn-shell hud-page">
          <TopBar
            crumb={sectionLabel(section)}
            crumbTo={sectionHome(section)}
            live={active && active.path !== pathname ? active : null}
            coachName={coachName}
            onCoach={section === "coach"}
          />
          <div className="mn-body">
            <MenuNav
              current={section}
              uid={uid}
              coachName={coachName}
            />
            <div
              ref={main}
              className="mn-main hud-scroll"
              data-testid="menu-main"
            >
              <InsideMenuShell.Provider value>
                <Outlet />
              </InsideMenuShell.Provider>
            </div>
          </div>
        </div>
      </ShellContext.Provider>
    </SignInGate>
  );
}

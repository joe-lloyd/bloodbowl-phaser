import { useEffect, useRef } from "react";
import { SettingsMenu } from "../hud/SoundToggle";
import { appSound, isListeningPage } from "../../sound/SoundManager";
import { Link, Outlet, useLocation, useNavigate } from "react-router-dom";
import { runsInstalled } from "../../../boundary/pwa";
import { previousEntryPath } from "../../../boundary/sessionHistory";
import { useAuth } from "../../hooks/useAuth";
import { useCoachProfile } from "../../hooks/useCoachProfile";
import { InsideMenuShell } from "../componentWarehouse/pageFrame";
import { CoachAvatar, MenuNav } from "./MenuNav";
import { type MenuSection, opensMatch, sectionOf } from "./menuSections";
import { ShellContext } from "./shellContext";
import { SignInGate } from "./SignInGate";
import { type ActiveMatch, useActiveMatch } from "./useActiveMatch";
import "./menu.css";
import { CompetitionConflicts } from "../competition/CompetitionConflicts";


function LivePill({ match }: { match: ActiveMatch }) {
  return (
    <Link className="mn-live" to={match.path} data-testid="live-match">
      <span className="mn-dot" aria-hidden="true" />
      <span className="mn-live-word">{match.label}</span>
      <b>{match.code}</b>
    </Link>
  );
}

function BackButton() {
  const navigate = useNavigate();
  useLocation();
  const previous = previousEntryPath();
  if (!runsInstalled || previous === null || opensMatch(previous)) return null;
  return (
    <button
      type="button"
      className="mn-back"
      aria-label="Back"
      onClick={() => void navigate(-1)}
    >
      <svg className="mn-icon" viewBox="0 0 24 24" aria-hidden="true">
        <path d="M15 5 8 12l7 7" />
      </svg>
    </button>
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
      <div className="mn-lead">
        <BackButton />
        <Link className="mn-brand" to="/" aria-label="Blood Bowl Sevens home">
          <span className="mn-shield" aria-hidden="true">7</span>
          <span className="mn-brand-name">Blood Bowl</span>
        </Link>
      </div>
      <MenuNav current={section} uid={uid} />
      <div className="mn-top-right">
        {section !== "music" && <SettingsMenu />}
        {live && <LivePill match={live} />}
        <Link
          className="mn-top-coach"
          to="/coach"
          aria-label={coachName ? "Coach profile" : "Sign in"}
          aria-current={section === "coach" ? "page" : undefined}
        >
          {coachName ? (
            <>
              <CoachAvatar name={coachName} />
              <span className="mn-coach-name">{coachName}</span>
            </>
          ) : (
            <span className="mn-signin">Sign in</span>
          )}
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
          >
            <InsideMenuShell.Provider value>
              <CompetitionConflicts />
              <Outlet />
            </InsideMenuShell.Provider>
          </div>
        </ShellContext.Provider>
      </SignInGate>
    </div>
  );
}

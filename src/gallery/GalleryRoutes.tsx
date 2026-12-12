import type { ReactNode } from "react";
import {
  MemoryRouter,
  Route,
  Routes,
  useLocation,
  useNavigate,
} from "react-router-dom";
import { EventBus } from "../services/EventBus";
import { CoachPage } from "../ui/components/menu/CoachPage";
import { MenuShell } from "../ui/components/menu/MenuShell";
import { PlayHome } from "../ui/components/menu/PlayHome";
import { ClubFounding } from "../ui/components/club/ClubFounding";
import { ClubHub } from "../ui/components/club/ClubHub";
import {
  EmptyState,
  HudButton,
  PageShell,
} from "../ui/components/componentWarehouse/HudKit";
import { CompetitionBuilder } from "../ui/components/pages/CompetitionBuilder";
import { CompetitionsHome } from "../ui/components/pages/CompetitionsHome";
import { CompetitionView } from "../ui/components/pages/CompetitionView";
import { FriendsPage } from "../ui/components/pages/FriendsPage";
import { OnlineLobby } from "../ui/components/pages/OnlineLobby";
import { PlayerPage } from "../ui/components/pages/PlayerPage";
import { SharedTeamBrowser } from "../ui/components/pages/SharedTeamBrowser";
import { SoundTest } from "../ui/components/pages/SoundTest";
import { TeamBuilder } from "../ui/components/pages/TeamBuilder";
import { TeamManagement } from "../ui/components/pages/TeamManagement";
import { TeamSelect } from "../ui/components/pages/TeamSelect";

function NotInGallery() {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  return (
    <PageShell width="narrow" className="flex flex-col justify-center">
      <EmptyState
        title="Not in the gallery"
        action={
          <div className="flex gap-3">
            <HudButton variant="ghost" onClick={() => void navigate(-1)}>
              Back
            </HudButton>
            <HudButton variant="primary" onClick={() => void navigate("/")}>
              Main menu
            </HudButton>
          </div>
        }
      >
        The game opens {pathname} here, and it needs the live pitch.
      </EmptyState>
    </PageShell>
  );
}

const galleryBus = new EventBus();

const PAGES: readonly [string, ReactNode][] = [
  ["/", <PlayHome key="menu" />],
  ["/coach", <CoachPage key="coach" />],
  ["/build-team", <TeamManagement key="teams" />],
  ["/build-team/new-team", <TeamBuilder key="new-team" />],
  ["/build-team/:teamId", <TeamBuilder key="team" />],
  ["/build-team/:teamId/player/:playerId", <PlayerPage key="player" />],
  ["/clubs", <ClubHub key="clubs" />],
  ["/clubs/new", <ClubFounding key="new-club" />],
  ["/clubs/:teamId", <TeamBuilder key="club" />],
  ["/shared-teams", <SharedTeamBrowser key="shared" />],
  ["/friends", <FriendsPage key="friends" />],
  ["/competitions", <CompetitionsHome key="competitions" filter="all" />],
  ["/competitions/finished", <CompetitionsHome key="finished" filter="finished" />],
  ["/leagues", <CompetitionsHome key="leagues" filter="league" />],
  ["/leagues/new", <CompetitionBuilder key="new-league" type="league" />],
  ["/leagues/:id", <CompetitionView key="league" type="league" />],
  ["/tournaments", <CompetitionsHome key="cups" filter="tournament" />],
  ["/tournaments/new", <CompetitionBuilder key="new-cup" type="tournament" />],
  ["/tournaments/:id", <CompetitionView key="cup" type="tournament" />],
  ["/select-team", <TeamSelect key="select" />],
  ["/online/host", <OnlineLobby key="host" mode="host" />],
  ["/online/join", <OnlineLobby key="join" mode="join" />],
  ["/online/lobby/:code", <OnlineLobby key="lobby" mode="host" />],
];

interface Place {
  path: string;
  own?: ReactNode;
}

export function GalleryRoutes({ path, own }: Place) {
  const [pathname = path] = path.split("?", 1);
  return (
    <MemoryRouter initialEntries={["/", path]} initialIndex={1}>
      <Routes>
        <Route element={<MenuShell />}>
          {own && <Route path={pathname} element={own} />}
          {PAGES.filter(([known]) => !own || known !== pathname).map(
            ([known, page]) => (
              <Route key={known} path={known} element={page} />
            )
          )}
        </Route>
        <Route
          path="/music"
          element={<SoundTest key="music" eventBus={galleryBus} />}
        />
        <Route path="*" element={<NotInGallery />} />
      </Routes>
    </MemoryRouter>
  );
}

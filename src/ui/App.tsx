import { BrowserRouter, Route, Routes, useParams } from "react-router-dom";
import { MenuShell } from "./components/menu/MenuShell";
import { PlayHome } from "./components/menu/PlayHome";
import { CoachPage } from "./components/menu/CoachPage";
import { TeamManagement } from "./components/pages/TeamManagement";
import { TeamBuilder } from "./components/pages/TeamBuilder";
import { PlayerPage } from "./components/pages/PlayerPage";
import { TeamSelect } from "./components/pages/TeamSelect";
import { Soundtrack } from "./components/pages/Soundtrack";
import { SoundTest } from "./components/pages/SoundTest";
import { OnlineLobby } from "./components/pages/OnlineLobby";
import { SharedTeamBrowser } from "./components/pages/SharedTeamBrowser";
import { ClubHub } from "./components/club/ClubHub";
import { ClubFounding } from "./components/club/ClubFounding";
import { SeasonPage } from "./components/club/SeasonPage";
import { CompetitionsHome } from "./components/pages/CompetitionsHome";
import { CompetitionBuilder } from "./components/pages/CompetitionBuilder";
import { CompetitionView } from "./components/pages/CompetitionView";
import { FriendsPage } from "./components/pages/FriendsPage";
import { mountAudio } from "./sound/SoundManager";
import { lazy, type ReactElement, useEffect } from "react";
import { EventBus } from "../services/EventBus";
import { useAuth } from "./hooks/useAuth";
import { useCoachPresence } from "./hooks/useSocial";
import { OfflineArtKeeper } from "./components/common/OfflineArtKeeper";
import { TeamLibraryGate } from "./components/TeamManagement/TeamLibraryGate";
import { AdminRoute } from "./AdminRoute";
import { deathbowlLobbyRoute, deathbowlPlayRoute } from "./deathbowlRoutes";
import {
  LazyComputerPlayPage,
  LazyGamePage,
  LazyKickoffPlaygroundPage,
  LazyOnlinePlayPage,
  MatchPage,
} from "./matchPages";
import { prefetchMatchPages } from "./matchPageModules";
import "./styles/fonts.css";
import "./styles/global.css";

const CareerPage = lazy(() => import("./career/CareerPage"));

interface AppProps {
  eventBus: EventBus;
}

function CoachPresence() {
  const { user } = useAuth();
  useCoachPresence(user?.uid ?? null);
  return null;
}

function LobbyAtCode() {
  const { code } = useParams();
  return <OnlineLobby key={code} mode="host" />;
}

function withTeamLibrary(page: ReactElement): ReactElement {
  return <TeamLibraryGate>{page}</TeamLibraryGate>;
}

export function App({ eventBus }: AppProps) {
  useEffect(mountAudio, []);
  useEffect(prefetchMatchPages, []);
  return (
    <BrowserRouter>
      <CoachPresence />
      <OfflineArtKeeper />
      <Routes>
        <Route path="/career" element={<MatchPage><CareerPage eventBus={eventBus} /></MatchPage>} />
        <Route element={<MenuShell />}>
          <Route path="/" element={<PlayHome />} />
          <Route path="/coach" element={<CoachPage />} />
          <Route
            path="/build-team"
            element={withTeamLibrary(<TeamManagement />)}
          />
          <Route
            path="/build-team/new-team"
            element={withTeamLibrary(<TeamBuilder />)}
          />
          <Route
            path="/build-team/:teamId"
            element={withTeamLibrary(<TeamBuilder />)}
          />
          <Route
            path="/build-team/:teamId/player/:playerId"
            element={withTeamLibrary(<PlayerPage />)}
          />
          <Route
            path="/clubs"
            element={withTeamLibrary(<ClubHub />)}
          />
          <Route
            path="/clubs/new"
            element={withTeamLibrary(<ClubFounding />)}
          />
          <Route
            path="/clubs/:teamId"
            element={withTeamLibrary(<TeamBuilder />)}
          />
          <Route
            path="/clubs/:teamId/season"
            element={withTeamLibrary(<SeasonPage />)}
          />
          <Route path="/shared-teams" element={<SharedTeamBrowser />} />
          <Route path="/friends" element={<FriendsPage />} />
          <Route
            path="/competitions"
            element={withTeamLibrary(<CompetitionsHome filter="all" />)}
          />
          <Route
            path="/competitions/finished"
            element={withTeamLibrary(<CompetitionsHome filter="finished" />)}
          />
          <Route
            path="/leagues"
            element={withTeamLibrary(<CompetitionsHome filter="league" />)}
          />
          <Route
            path="/leagues/new"
            element={<CompetitionBuilder type="league" />}
          />
          <Route
            path="/leagues/:id"
            element={withTeamLibrary(<CompetitionView type="league" />)}
          />
          <Route
            path="/tournaments"
            element={withTeamLibrary(<CompetitionsHome filter="tournament" />)}
          />
          <Route
            path="/tournaments/new"
            element={<CompetitionBuilder type="tournament" />}
          />
          <Route
            path="/tournaments/:id"
            element={withTeamLibrary(<CompetitionView type="tournament" />)}
          />
          <Route
            path="/select-team"
            element={withTeamLibrary(<TeamSelect />)}
          />
          <Route
            path="/online/host"
            element={withTeamLibrary(<OnlineLobby mode="host" />)}
          />
          <Route
            path="/online/join"
            element={withTeamLibrary(<OnlineLobby key="join" mode="join" />)}
          />
          <Route
            path="/online/lobby/:code"
            element={withTeamLibrary(<LobbyAtCode />)}
          />
          <Route path="/music" element={<Soundtrack />} />
          <Route
            path="/sound-test"
            element={<AdminRoute><SoundTest eventBus={eventBus} /></AdminRoute>}
          />
          {deathbowlLobbyRoute()}
        </Route>
        <Route
          path="/online/play/:code"
          element={
            <MatchPage>
              <LazyOnlinePlayPage eventBus={eventBus} />
            </MatchPage>
          }
        />
        <Route
          path="/play"
          element={
            <MatchPage>
              <LazyGamePage eventBus={eventBus} mode="normal" />
            </MatchPage>
          }
        />
        <Route
          path="/play/computer"
          element={
            <MatchPage>
              <LazyComputerPlayPage eventBus={eventBus} />
            </MatchPage>
          }
        />
        <Route
          path="/sand-box"
          element={
            <AdminRoute>
              <MatchPage>
                <LazyGamePage eventBus={eventBus} mode="sandbox" />
              </MatchPage>
            </AdminRoute>
          }
        />
        <Route
          path="/kickoff-playground"
          element={
            <AdminRoute>
              <MatchPage>
                <LazyKickoffPlaygroundPage eventBus={eventBus} />
              </MatchPage>
            </AdminRoute>
          }
        />
        {deathbowlPlayRoute(eventBus)}
      </Routes>
    </BrowserRouter>
  );
}

import type { ReactElement } from "react";
import { Navigate, Route, Routes, useParams } from "react-router-dom";
import type { EventBus } from "../services/EventBus";
import { AdminRoute } from "./AdminRoute";
import { CoachPage } from "./components/menu/CoachPage";
import { TeamManagement } from "./components/pages/TeamManagement";
import { TeamBuilder } from "./components/pages/TeamBuilder";
import { PlayerPage } from "./components/pages/PlayerPage";
import { TeamSelect } from "./components/pages/TeamSelect";
import { Soundtrack } from "./components/pages/Soundtrack";
import { SoundTest } from "./components/pages/SoundTest";
import { OnlineLobby } from "./components/pages/OnlineLobby";
import { ClubHub } from "./components/club/ClubHub";
import { ClubFounding } from "./components/club/ClubFounding";
import { SeasonPage } from "./components/club/SeasonPage";
import { CompetitionsHome } from "./components/pages/CompetitionsHome";
import { CompetitionBuilder } from "./components/pages/CompetitionBuilder";
import { CompetitionView } from "./components/pages/CompetitionView";
import { FriendsPage } from "./components/pages/FriendsPage";
import { TeamLibraryGate } from "./components/TeamManagement/TeamLibraryGate";
import { DeathbowlLobby } from "./components/pages/DeathbowlLobby";

function LobbyAtCode() {
  const { code } = useParams();
  return <OnlineLobby key={code} mode="host" />;
}

function withTeamLibrary(page: ReactElement): ReactElement {
  return <TeamLibraryGate>{page}</TeamLibraryGate>;
}

function teamRoutes() {
  return (
    <>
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
      <Route path="/shared-teams" element={<Navigate to="/build-team" replace />} />
    </>
  );
}

function competitionRoutes() {
  return (
    <>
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
    </>
  );
}

function playRoutes(eventBus: EventBus) {
  return (
    <>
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
      <Route path="/deathbowl" element={withTeamLibrary(<DeathbowlLobby />)} />
    </>
  );
}

export default function MenuPages({ eventBus }: { eventBus: EventBus }) {
  return (
    <Routes>
      {teamRoutes()}
      {competitionRoutes()}
      {playRoutes(eventBus)}
    </Routes>
  );
}

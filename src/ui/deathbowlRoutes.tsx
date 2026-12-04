import { Route } from "react-router-dom";
import { type EventBus } from "../services/EventBus";
import { TeamLibraryGate } from "./components/TeamManagement/TeamLibraryGate";
import { DeathbowlLobby } from "./components/pages/DeathbowlLobby";
import { DeathbowlPlayPage } from "./pages/DeathbowlPlayPage";

export function deathbowlLobbyRoute() {
  return (
    <Route
      path="/deathbowl"
      element={
        <TeamLibraryGate>
          <DeathbowlLobby />
        </TeamLibraryGate>
      }
    />
  );
}

export function deathbowlPlayRoute(eventBus: EventBus) {
  return (
    <Route
      path="/deathbowl/play"
      element={
        <DeathbowlPlayPage eventBus={eventBus} />
      }
    />
  );
}

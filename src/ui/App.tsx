import { BrowserRouter, Route, Routes } from "react-router-dom";
import { MenuShell } from "./components/menu/MenuShell";
import { PlayHome } from "./components/menu/PlayHome";
import { mountAudio } from "./sound/SoundManager";
import { mountPad } from "./pad/mountPad";
import { lazy, useEffect } from "react";
import { EventBus } from "../services/EventBus";
import { useAuth } from "./hooks/useAuth";
import { AdminRoute } from "./AdminRoute";
import {
  LazyComputerPlayPage,
  LazyDeathbowlPlayPage,
  LazyGamePage,
  LazyKickoffPlaygroundPage,
  LazyOnlinePlayPage,
  MatchPage,
} from "./matchPages";
import { Deferred, PageNotLoaded } from "./components/common/Deferred";
import { menuPages, prefetchPages } from "./pageModules";
import "./styles/fonts.css";
import "./styles/global.css";

const CareerPage = lazy(() => import("./career/CareerPage"));
const MenuPages = lazy(menuPages);
const OfflineArtKeeper = lazy(() => import("./components/common/OfflineArtKeeper"));
const CoachPresence = lazy(() => import("./components/social/CoachPresence"));

interface AppProps {
  eventBus: EventBus;
}

function Background() {
  const { user } = useAuth();
  return (
    <Deferred>
      <OfflineArtKeeper />
      {user && <CoachPresence uid={user.uid} />}
    </Deferred>
  );
}

export function App({ eventBus }: AppProps) {
  useEffect(mountAudio, []);
  useEffect(mountPad, []);
  useEffect(prefetchPages, []);
  return (
    <BrowserRouter>
      <Background />
      <Routes>
        <Route path="/career" element={<MatchPage><CareerPage /></MatchPage>} />
        <Route element={<MenuShell />}>
          <Route path="/" element={<PlayHome />} />
          <Route path="*" element={<Deferred failed={<PageNotLoaded />}><MenuPages eventBus={eventBus} /></Deferred>} />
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
        <Route
          path="/deathbowl/play"
          element={
            <MatchPage>
              <LazyDeathbowlPlayPage eventBus={eventBus} />
            </MatchPage>
          }
        />
      </Routes>
    </BrowserRouter>
  );
}

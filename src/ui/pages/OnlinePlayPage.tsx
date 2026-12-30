import { useEffect, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { EventBus } from "../../services/EventBus";
import { GamePage } from "./GamePage";
import { loadRustModule } from "../../boundary/rustHost";
import { HostEventBus } from "../../rust/HostEventBus";
import { usesRustEngine } from "../../rust/engineSwitch";
import type { RustMatch } from "../../rust/RustMatch";
import { createRustOnlineMatch } from "../../rust/lockstep";
import { RustGamePage } from "../../rust/RustGamePage";
import { useAuth } from "../hooks/useAuth";
import {
  seedFor,
  requestEndMatch,
  cancelEndMatch,
  finishMatch,
  clearActiveMatchCode,
  describeConnection,
  playHold,
  type LobbyDoc,
  type OwnLink,
} from "../../firebase/lobby";
import { markPresent, watchMatch } from "../../firebase/matchPresence";
import { fetchMatch } from "../../firebase/matchSaves";
import {
  createOnlineMatch,
  setActiveOnlineMatch,
  type OnlineMatch,
  type CreateMatchOptions,
} from "../../network/OnlineMatch";
import { type OnlineMatchMenuProps } from "../components/hud/GameHUD";
import { rememberFixturePartner } from "../../social/fixturePartner";
import { GameEventNames } from "../../types/events";
import {
  DialogActions,
  DialogShell,
  HudButton,
  Notice,
} from "../components/componentWarehouse/HudKit";
import { OnlineCoinFlip } from "./OnlineCoinFlip";
import { TurnClock } from "./TurnClock";
import { RefusalNotice } from "../components/hud/RefusalNotice";
import { MatchBanner } from "./ConnectionBanner";

interface OnlinePlayPageProps {
  eventBus: EventBus;
}

function openPhaserMatch(options: CreateMatchOptions) {
  return { match: createOnlineMatch(options), board: undefined };
}

async function matchFactory(eventBus: EventBus) {
  if (eventBus instanceof HostEventBus) {
    const { Host } = await loadRustModule();
    return (options: CreateMatchOptions) => createRustOnlineMatch({ ...options, eventBus }, Host);
  }
  return openPhaserMatch;
}

export function OnlinePlayPage({ eventBus: pageBus }: OnlinePlayPageProps) {
  const [eventBus] = useState(() => usesRustEngine() ? new HostEventBus() : pageBus);
  const [board, setBoard] = useState<RustMatch>();
  const { code } = useParams();
  const navigate = useNavigate();
  const { user } = useAuth();
  const matchRef = useRef<OnlineMatch | null>(null);
  const [match, setMatch] = useState<OnlineMatch | null>(null);
  const [lobby, setLobby] = useState<LobbyDoc | null>(null);
  const [resumed, setResumed] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const leftRef = useRef(false);

  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const id = setInterval(() => {
      setNow(Date.now());
    }, 2000);
    return () => {
      clearInterval(id);
    };
  }, []);

  useEffect(() => {
    if (!code || !user || matchRef.current) return;
    let cancelled = false;

    void (async () => {
      try {
        const loaded = await fetchMatch(code);
        if (!loaded) throw new Error("Match not found.");
        if (loaded.status !== "active")
          throw new Error("This match has not started (or is over).");
        if (cancelled) return;
        setLobby((current) => current ?? loaded);
        rememberFixturePartner(loaded, user.uid);

        const seed = await seedFor(loaded);
        const create = await matchFactory(eventBus);
        if (cancelled) return;
        const { match: created, board: opened } = create({
          lobby: loaded,
          user,
          eventBus,
          seed,
        });
        created.onFatalError((message) => {
          setError(message);
        });
        matchRef.current = created;
        setActiveOnlineMatch(created);
        setBoard(opened);
        setMatch(created);
        setResumed(!!loaded.snapshot);
      } catch (error_) {
        if (!cancelled) setError(error_ instanceof Error ? error_.message : String(error_));
      }
    })();

    return () => {
      cancelled = true;
      matchRef.current?.close();
      matchRef.current = null;
      setActiveOnlineMatch(null);
    };
  }, [code, user, eventBus]);

  const [link, setLink] = useState<OwnLink>({
    state: "online",
    confirmedSeen: null,
  });
  useEffect(() => {
    if (!code || !user) return;
    return watchMatch({ code, uid: user.uid, onLobby: setLobby, onLink: setLink });
  }, [code, user]);

  useEffect(() => {
    if (!user || !lobby || leftRef.current) return;
    if (!(lobby.status === "finished" || lobby.status === "abandoned")) {
      return;
    }

    leftRef.current = true;
    void clearActiveMatchCode(user.uid);
    navigate("/", { replace: true });
  }, [lobby, user, navigate]);

  if (error) {
    return (
      <div className="hud-page flex h-full w-full flex-col items-center justify-center gap-4 px-6">
        <Notice tone="bad" role="alert" className="w-full max-w-md">
          {error}
        </Notice>
        <HudButton variant="ghost" onClick={() => navigate("/")}>
          Back to menu
        </HudButton>
      </div>
    );
  }

  if (!user || !match) {
    return (
      <div className="hud-page flex h-full w-full items-center justify-center">
        <p role="status" className="hud-label text-hud-base text-hud-dim">
          Connecting to match…
        </p>
      </div>
    );
  }

  const leave = () => {
    leftRef.current = true;
    navigate("/");
  };

  const endRequest = endRequestFrom(lobby, user.uid);
  const { connection, hold } = opponentPresence(
    lobby,
    user.uid,
    link,
    now
  );

  const reportMenuActionFailed = (action: string) => (error: unknown) => {
    console.warn(`[Online] ${action} failed:`, error);
    eventBus.emit(
      GameEventNames.UI_Notification,
      `Couldn't reach the server — ${action} failed. Try again.`
    );
  };

  const onlineMenu: OnlineMatchMenuProps | undefined = code
    ? {
        role: match.role,
        opponentName: match.opponentName,
        connection,
        endRequest,
        onSaveAndExit: () => {
          match.saveState();
          leave();
        },
        onRequestEndMatch: () =>
          requestEndMatch(code, user.uid).catch(
            reportMenuActionFailed("proposing to end the match")
          ),
        onCancelEndMatch: () =>
          cancelEndMatch(code).catch(
            reportMenuActionFailed("cancelling the end-match request")
          ),
        onForceAbandon: () =>
          finishMatch(code, "abandoned").catch(
            reportMenuActionFailed("ending the match")
          ),

        onReconnect: () => {
          void markPresent(code, user.uid).catch(
            reportMenuActionFailed("reconnecting")
          );
        },
      }
    : undefined;

  return (
    <div className="w-full h-full relative">
      {board ? <RustGamePage connected={board} onlineMenu={onlineMenu} /> : <GamePage
        eventBus={eventBus}
        mode="normal"
        teams={match.teams}
        progressionEnabled={lobby?.settings.progressionEnabled ?? false}
        competitionContext={lobby?.competitionContext}
        onlineMenu={onlineMenu}
        resumed={resumed}
      />}
      <MatchBanner
        match={match}
        eventBus={eventBus}
        opponentName={match.opponentName}
        connection={connection}
      />
      <RefusalNotice eventBus={eventBus} />

      {lobby && code && (
        <TurnClock
          code={code}
          lobby={lobby}
          match={match}
          eventBus={eventBus}
          user={user}
          {...awayProps(hold)}
          offline={connection === "offline"}
        />
      )}

      {lobby && code && (
        <OnlineCoinFlip
          code={code}
          lobby={lobby}
          match={match}
          eventBus={eventBus}
        />
      )}

      {endRequest === "theirs" && code && (
        <EndMatchModal
          opponentName={match.opponentName}
          onAgree={() =>
            finishMatch(code, "finished").catch(
              reportMenuActionFailed("ending the match")
            )
          }
          onDecline={() =>
            cancelEndMatch(code).catch(
              reportMenuActionFailed("declining the end-match request")
            )
          }
        />
      )}
    </div>
  );
}

function endRequestFrom(
  lobby: LobbyDoc | null,
  uid: string
): OnlineMatchMenuProps["endRequest"] {
  const endRequestBy = lobby?.endRequestBy ?? null;
  if (endRequestBy === null) return "none";
  return endRequestBy === uid ? "mine" : "theirs";
}

function opponentPresence(
  lobby: LobbyDoc | null,
  uid: string,
  link: OwnLink,
  now: number
) {
  const opponentUid = lobby
    ? uid === lobby.hostUid
      ? lobby.guestUid
      : lobby.hostUid
    : null;
  if (!lobby || !opponentUid)
    return { connection: "online" as const, hold: null };

  return {
    connection: describeConnection({ lobby,opponentUid,link: link.state,now }),
    hold: playHold({ lobby, opponentUid, link, now }),
  };
}

function awayProps(hold: ReturnType<typeof playHold>) {
  return {
    opponentAway: hold != null,
    awaySince: hold?.since ?? null,
    awayIsMe: hold?.absent === "me",
  };
}

function EndMatchModal({
  opponentName,
  onAgree,
  onDecline,
}: {
  opponentName: string;
  onAgree: () => void;
  onDecline: () => void;
}) {
  return (
    <DialogShell
      zClass="z-[110]"
      placement="center"
      backdrop="heavy"
      tone="blood"
      title="End Match?"
      actions={
        <DialogActions>
          <HudButton variant="ghost" onClick={onDecline}>
            Keep Playing
          </HudButton>
          <HudButton variant="primary" onClick={onAgree}>
            End Match
          </HudButton>
        </DialogActions>
      }
    >
      <p>
        {opponentName} wants to end the match. Agree to finish it for both of
        you?
      </p>
    </DialogShell>
  );
}

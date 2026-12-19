import { type ReactNode, useEffect, useMemo, useRef, useState } from "react";
import { LibraryHeader, EmptyLibrary } from "../menu/TeamCard";
import { VenueArt } from "../menu/SavedMatch";
import { ShareCode } from "../social/ShareCode";
import { TeamLineup } from "../common/TeamLineup";
import { turnTimerLabel } from "../../../social/openGames";
import {
  Link,
  useLocation,
  useNavigate,
  useParams,
  useSearchParams,
} from "react-router-dom";
import {
  hudButtonClass,
  Field,
  HudButton,
  Notice,
  PageShell,
  Panel,
  Section,
} from "../componentWarehouse/HudKit";
import { useAuth } from "../../hooks/useAuth";
import { useTeamLibrary } from "../../hooks/useTeamLibrary";
import {
  type LobbyDoc,
  type LobbyPlayer,
  type LobbySettings,
  canStart,
  commitSeed,
  createLobby,
  revealSeed,
  joinLobby,
  selectTeam,
  setReady,
  startLobbyMatch,
  subscribeLobby,
  updateSettings,
  lobbyGameType,
  teamFitsLobby,
} from "../../../firebase/lobby";
import { resolveCoachName } from "../../../firebase/coaches";
import { useFriends } from "../../hooks/useSocial";
import { InviteInbox } from "../social/InviteInbox";
import { FriendButton, InviteFriendsPanel } from "../social/LobbyFriends";
import { OpenGames } from "../social/OpenGames";
import { OpenLobbyToggle } from "../social/OpenLobbyToggle";
import { type Team } from "../../../types/Team";
import type { HostedFixture } from "../competition/useFixtureLaunch";
import {
  currentLobby,
  type LobbyPitch,
  setLobbyPitch,
  vacateWhenGuestLeaves,
} from "./lobbyChoices";
import { LeaveLobbyDialog } from "./LeaveLobbyDialog";
import {
  acceptLobbyInvite,
  sendFixtureInvite,
} from "../../../firebase/invites";
import { type GameType, GAME_TYPE_LABELS, isGameType } from "../../../game/variants/gameTypes";
import { teamPlaysGameType } from "../../../game/rules/rosterLegality";
import { GameTypeSelector } from "../common/GameTypeSelector";
import { isVenue, type Venue } from "../../../game/variants/pitchLayouts";
import { gameTypeRules } from "../../../game/variants/gameTypeRules";
import type { TeamValueRange } from "../../../social/teamValueRange";
import { TeamChoice } from "./TeamChoice";
import { FixtureSide } from "./FixtureSide";
import { useFixtureSideFollow } from "./useFixtureSideFollow";
import { TeamValueSetting } from "./TeamValueSetting";
import { SignInPrompt } from "../menu/SignInGate";

import "./lobby.css";

type Mode = "host" | "join";

function linkedPitch(params: URLSearchParams): LobbyPitch | undefined {
  const gameType = params.get("gameType");
  if (!isGameType(gameType)) return undefined;
  const venue = params.get("venue");
  const fits = gameTypeRules(gameType).venues.some((own) => own === venue);
  return isVenue(venue) && fits ? { gameType, venue } : { gameType };
}

function useLobbyLink(): { code: string; pitch: LobbyPitch | undefined } {
  const [searchParams] = useSearchParams();
  return useMemo(
    () => ({
      code: searchParams.get("code") ?? "",
      pitch: linkedPitch(searchParams),
    }),
    [searchParams]
  );
}

async function openLobby(
  uid: string,
  fixture: HostedFixture | undefined
): Promise<string> {
  const coachName = await resolveCoachName(uid);
  const created = await createLobby(uid, coachName, fixture);
  if (fixture) await inviteOpponent(created.code, uid, fixture);
  return created.code;
}

async function hostLobby(
  uid: string,
  fixture: HostedFixture | undefined,
  pitch: LobbyPitch | undefined
): Promise<{ code: string; playing: boolean }> {
  const found = await currentLobby(uid, fixture);
  if (found?.playing) return found;
  const code = found?.code ?? (await openLobby(uid, fixture));
  if (!fixture && pitch) await setLobbyPitch(code, pitch);
  return { code, playing: false };
}

export function OnlineLobby({ mode }: { mode: Mode }) {
  const navigate = useNavigate();
  const location = useLocation();
  const { code: routeCode } = useParams();
  const { user } = useAuth();
  const [lobby, setLobby] = useState<LobbyDoc | null>(null);
  const [closed, setClosed] = useState(false);
  const [code, setCode] = useState<string | null>(routeCode ?? null);
  const link = useLobbyLink();
  const [joinInput, setJoinInput] = useState(link.code);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirmingLeave, setConfirmingLeave] = useState(false);
  const competitionFixture = (
    location.state as {
      competitionFixture?: HostedFixture;
    } | null
  )?.competitionFixture;

  const [library] = useTeamLibrary();
  const friends = useFriends(user?.uid ?? null);

  const myTeams = user ? library.filter((team) => !team.computerCoached) : [];

  useEffect(() => {
    if (mode !== "host" || code || !user) return;
    let cancelled = false;
    setBusy(true);
    void (async () => {
      try {
        const hosted = await hostLobby(user.uid, competitionFixture, link.pitch);
        if (cancelled) return;
        if (hosted.playing) {
          navigate(`/online/play/${hosted.code}`, { replace: true });
          return;
        }
        setCode(hosted.code);
      } catch (error_) {
        if (!cancelled) setError(error_ instanceof Error ? error_.message : String(error_));
      } finally {
        if (!cancelled) setBusy(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [mode, code, user, navigate, competitionFixture, link.pitch]);

  useEffect(() => {
    if (!code) return;
    return subscribeLobby(code, (next) => {
      setClosed(next === "closed");
      setLobby(next === "closed" ? null : next);
    });
  }, [code]);

  const myUid = user?.uid;
  const { committed, revealed, bothCommitted } = seedProgress(lobby, myUid);
  useEffect(() => {
    if (!lobby || !myUid || lobby.status !== "lobby" || !lobby.guestUid) return;
    if (!committed) void commitSeed(lobby.code, myUid);
    else if (bothCommitted && !revealed) void revealSeed(lobby.code, myUid);
  }, [
    lobby?.code,
    lobby?.status,
    lobby?.guestUid,
    myUid,
    committed,
    bothCommitted,
    revealed,
  ]);

  useEffect(() => {
    if (lobby?.status === "active" && code) {
      navigate(`/online/play/${code}`);
    }
  }, [lobby?.status, code, navigate]);
  useFixtureSideFollow(lobby, myUid);

  if (!user) return <PageShell><SignInPrompt purpose="match" /></PageShell>;

  if (!code) {
    const enter = async (joining: () => Promise<string>) => {
      setError(null);
      setBusy(true);
      try {
        const joined = await joining();
        setCode(joined);
        void navigate(`/online/lobby/${joined}`, { replace: true });
      } catch (error_) {
        setError(error_ instanceof Error ? error_.message : String(error_));
      } finally {
        setBusy(false);
      }
    };
    const join = (target: string) =>
      enter(async () => {
        const coachName = await resolveCoachName(user.uid);
        const joined = await joinLobby(target, user.uid, coachName);
        return joined.code;
      });
    return (
      <JoinOnce code={link.code} onJoin={(target) => void join(target)}>
        <JoinByCode
          inbox={
            <InviteInbox
              layout="panel"
              uid={user.uid}
              busy={busy}
              onAccept={(invite) => void enter(() => acceptLobbyInvite(invite))}
            />
          }
          openGames={
            <OpenGames
              uid={user.uid}
              busy={busy}
              onJoin={(target) => void join(target)}
            />
          }
          joinInput={joinInput}
          onJoinInput={setJoinInput}
          busy={busy}
          error={error}
          onJoin={() => void join(joinInput)}
        />
      </JoinOnce>
    );
  }

  if (!lobby) {
    return closed ? (
      <LobbyClosed />
    ) : (
      <LobbyLoading busy={busy} error={error} />
    );
  }

  const isHost = user.uid === lobby.hostUid;
  const me = lobby.players[user.uid];
  const opponentUid = isHost ? lobby.guestUid : lobby.hostUid;

  const leave = () => {
    if (isHost) {
      setConfirmingLeave(true);
      return;
    }
    setError(null);
    vacateWhenGuestLeaves(lobby, user.uid)
      .then(() => navigate("/"))
      .catch((reason: unknown) => {
        setError(
          `Could not give up your seat: ${reason instanceof Error ? reason.message : String(reason)}`
        );
      });
  };
  return (
    <PageShell
      className="mn-library mn-lobby"
      actionBar={
        <LobbyActions
          lobby={lobby}
          isHost={isHost}
          me={me}
          onLeave={leave}
          onReady={() => void setReady(lobby.code, user.uid, !me?.ready)}
          onStart={() => {
            startLobbyMatch(lobby.code).catch((reason: unknown) => {
              setError(
                reason instanceof Error ? reason.message : String(reason)
              );
            });
          }}
        />
      }
    >
      <LibraryHeader title="Match lobby" back={{ label: "Leave the lobby", onClick: leave }}>
        <ShareCode key={lobby.code} kind="lobby" value={lobby.code} />
      </LibraryHeader>
      {lobby.competitionContext && (
        <p className="mb-3">Competition fixture {lobby.competitionContext.fixtureId}</p>
      )}
      <LobbyPlayers
        lobby={lobby}
        isHost={isHost}
        opponentAction={
          opponentUid && (
            <FriendButton me={user.uid} other={opponentUid} friends={friends} />
          )
        }
      >
        {lobby.fixtureTeams && me?.team ? (
          <FixtureSide
            lobby={lobby}
            me={me}
            myTeams={myTeams}
            onPick={(team) => void selectTeam(lobby.code, user.uid, team)}
          />
        ) : (
          <TeamPicker
            me={me}
            myTeams={myTeams}
            gameType={lobbyGameType(lobby)}
            teamValue={lobby.settings.teamValue}
            onPick={(team) => void selectTeam(lobby.code, user.uid, team)}
          />
        )}
      </LobbyPlayers>
      <LobbyRules
        lobby={lobby}
        isHost={isHost}
        onChange={(settings) => void updateSettings(lobby.code, settings)}
      />
      {isHost && !lobby.guestUid && !lobby.reservedFor ? (
        <EmptyLibrary title="Invite a coach" description={lobby.competitionContext ? "Share the code or invite a friend." : "Share the code or list the game so anyone can join."}>
          {!lobby.competitionContext && <OpenLobbyToggle lobby={lobby} uid={user.uid} />}
          <InviteFriendsPanel me={user.uid} code={lobby.code} friends={friends} />
        </EmptyLibrary>
      ) : (
        <ReadyCheck lobby={lobby} me={me} isHost={isHost} />
      )}

      {error && <ErrorText text={error} />}
      {confirmingLeave && (
        <LeaveLobbyDialog
          lobby={lobby}
          uid={user.uid}
          onStay={() => {
            setConfirmingLeave(false);
          }}
          onError={setError}
        />
      )}
    </PageShell>
  );
}

async function inviteOpponent(
  code: string,
  fromUid: string,
  fixture: HostedFixture
): Promise<void> {
  if (!fixture.reservedFor) return;
  await sendFixtureInvite({
    fromUid,
    toUid: fixture.reservedFor,
    code,
    context: fixture.context,
    competitionName: fixture.competitionName,
  }).catch((error: unknown) => {
    console.warn("[lobby] could not invite the other coach", error);
  });
}

function seedProgress(lobby: LobbyDoc | null, myUid = "") {
  const commits = lobby?.seedCommits ?? {};
  const reveals = lobby?.seedReveals ?? {};
  return {
    committed: !!commits[myUid],
    revealed: !!reveals[myUid],
    bothCommitted:
      !!lobby?.guestUid &&
      !!commits[lobby.hostUid] &&
      !!commits[lobby.guestUid],
  };
}

function playerWait(
  lobby: LobbyDoc,
  player: LobbyPlayer | null | undefined,
  name: string
): string | null {
  if (!player) return null;
  if (!player.team) return `${name} to pick a team`;
  if (!teamPlaysGameType(player.team, lobbyGameType(lobby)))
    return `${name} to pick a team that fits the game type`;
  if (!teamFitsLobby(player.team, lobby))
    return `${name} to pick a team inside the team value range`;
  return player.ready ? null : `${name} to ready up`;
}

function lobbyWaitingOn(
  lobby: LobbyDoc,
  me: LobbyPlayer | undefined,
  isHost: boolean
): string[] {
  const opponentUid = isHost ? lobby.guestUid : lobby.hostUid;
  const opponent = opponentUid ? lobby.players[opponentUid] : null;
  return [
    lobby.guestUid ? null : "an opponent to join",
    playerWait(lobby, me, "you"),
    opponent ? playerWait(lobby, opponent, opponent.displayName) : null,
  ].filter((line): line is string => Boolean(line));
}

function JoinOnce({
  code,
  onJoin,
  children,
}: {
  code: string;
  onJoin: (code: string) => void;
  children: ReactNode;
}) {
  const joined = useRef(false);
  useEffect(() => {
    if (code.length !== 6 || joined.current) return;
    joined.current = true;
    onJoin(code);
  }, [code, onJoin]);
  return children;
}

function JoinByCode({
  inbox,
  openGames,
  joinInput,
  onJoinInput,
  busy,
  error,
  onJoin,
}: {
  inbox: ReactNode;
  openGames: ReactNode;
  joinInput: string;
  onJoinInput: (value: string) => void;
  busy: boolean;
  error: string | null;
  onJoin: () => void;
}) {
  return (
    <PageShell className="mn-library mn-lobby">
      <LibraryHeader title="Join a game" back={{ label: "Back to play", to: "/" }}>
        <form className="mn-lobby-join" onSubmit={(event) => {
          event.preventDefault();
          onJoin();
        }}>
          <input
            value={joinInput}
            onChange={(event) => { onJoinInput(event.target.value.toUpperCase()); }}
            placeholder="Six-character code"
            maxLength={6}
            aria-label="Match code"
            autoComplete="off"
            className="hud-field"
          />
          <HudButton type="submit" variant="primary" disabled={busy || joinInput.trim().length < 6}>
            Join
          </HudButton>
        </form>
      </LibraryHeader>
      {error && <ErrorText text={error} />}
      <div className="mn-lobby-columns">{openGames}{inbox}</div>
    </PageShell>
  );
}

function LobbyLoading({
  busy,
  error,
}: {
  busy: boolean;
  error: string | null;
}) {
  return (
    <PageShell
      width="narrow"
      className="flex flex-col items-center justify-center gap-4"
    >
      <p role="status" className="hud-label text-hud-base text-hud-dim">
        {busy ? "Creating lobby…" : "Loading lobby…"}
      </p>
      {error && <ErrorText text={error} />}
    </PageShell>
  );
}

function LobbyClosed() {
  return (
    <PageShell>
      <EmptyLibrary title="Lobby closed" description="You can still join another open game.">
        <Link to="/online/join" className={hudButtonClass("primary")}>Open games</Link>
        <Link to="/" className={hudButtonClass()}>Back to play</Link>
      </EmptyLibrary>
    </PageShell>
  );
}

function ReadyCheck({ lobby, me, isHost }: {
  lobby: LobbyDoc;
  me: LobbyPlayer | undefined;
  isHost: boolean;
}) {
  const waiting = lobbyWaitingOn(lobby, me, isHost);
  const host = lobby.players[lobby.hostUid]?.displayName ?? "The host";
  const start = canStart(lobby);
  const progress = start ? `${host} can start the match.` : "Preparing the match…";
  return (
    <section className="mn-empty-library mn-lobby-check" role="status" data-startable={start}>
      <VenueArt venue={lobby.settings.venue ?? gameTypeRules(lobbyGameType(lobby)).venues[0]} />
      <h2>{waiting.length > 0 ? "Ready check" : "Both coaches ready"}</h2>
      <p>{waiting.length > 0 ? `Waiting for ${waiting.join(", ")}.` : progress}</p>
    </section>
  );
}

function LobbyActions({
  lobby,
  isHost,
  me,
  onLeave,
  onReady,
  onStart,
}: {
  lobby: LobbyDoc;
  isHost: boolean;
  me: LobbyPlayer | undefined;
  onLeave: () => void;
  onReady: () => void;
  onStart: () => void;
}) {
  const startable = isHost && canStart(lobby);
  return (
    <>
      <HudButton variant="ghost" onClick={onLeave}>
        Leave
      </HudButton>
      <div className="mn-lobby-controls">
        <HudButton
          variant={startable || me?.ready ? "secondary" : "primary"}
          disabled={!me?.team || (!me.ready && !teamFitsLobby(me.team, lobby))}
          onClick={onReady}
        >
          {me?.ready ? "Not ready" : "Ready!"}
        </HudButton>
        {isHost && (
          <HudButton
            variant={startable ? "primary" : "secondary"}
            disabled={!canStart(lobby)}
            onClick={onStart}
          >
            Start Match
          </HudButton>
        )}
      </div>
    </>
  );
}

function LobbyPlayers({
  lobby,
  isHost,
  opponentAction,
  children,
}: {
  children: ReactNode;
  lobby: LobbyDoc;
  isHost: boolean;
  opponentAction: ReactNode;
}) {
  return (
    <div className="mn-lobby-columns">
      <PlayerCard
        label="Host"
        player={lobby.players[lobby.hostUid]}
        action={isHost ? children : opponentAction}
      />
      <PlayerCard
        label="Guest"
        player={lobby.guestUid ? lobby.players[lobby.guestUid] : null}
        action={isHost ? opponentAction : children}
      />
    </div>
  );
}

function TeamPicker({
  me,
  myTeams,
  gameType,
  teamValue,
  onPick,
}: {
  me: LobbyPlayer | undefined;
  myTeams: Team[];
  gameType: GameType;
  teamValue: TeamValueRange | undefined;
  onPick: (team: Team) => void;
}) {
  if (myTeams.length === 0)
    return (
      <p className="font-hud-body text-hud-base text-hud-dim">
        <Link to="/build-team/new-team" className="text-hud-gold underline">Build a team</Link>
      </p>
    );
  return (
    <TeamChoice
      chosen={me?.team ?? null}
      myTeams={myTeams}
      gameType={gameType}
      teamValue={teamValue}
      onPick={onPick}
    />
  );
}

function PlayerCard({ label, player, action }: {
  label: "Host" | "Guest";
  player: LobbyPlayer | null | undefined;
  action: ReactNode;
}) {
  return (
    <Panel className="mn-lobby-seat mn-anim">
      {player?.team
        ? <TeamLineup team={player.team} flip={label === "Guest"} />
        : <span className="mn-avatar" aria-hidden>?</span>}
      <div className="mn-lobby-coach">
        <h2>{player ? player.displayName : "Open seat"}</h2>
        <p>{label} · {player?.team?.name ?? "No team"}</p>
      </div>
      {player ? (
        <div className="mn-lobby-choice">
          <strong className={player.ready ? "text-hud-good" : "text-hud-dim"}>
            {player.ready ? "✓ Ready" : "Not ready"}
          </strong>
          {action}
        </div>
      ) : <span className="hud-label">Waiting</span>}
    </Panel>
  );
}

function LobbyRules({ lobby, isHost, onChange }: {
  lobby: LobbyDoc;
  isHost: boolean;
  onChange: (settings: LobbySettings) => void;
}) {
  const [open, setOpen] = useState(false);
  const { settings } = lobby;
  const label = isHost ? "Edit rules" : "View rules";
  return (
    <>
      <div className="mn-lobby-rules">
        <span>{GAME_TYPE_LABELS[lobbyGameType(lobby)]}</span>
        <span>{turnTimerLabel(settings.turnSeconds)}</span>
        <span>{settings.timeoutBankMs / 60_000} min bank</span>
        <HudButton aria-expanded={open} onClick={() => { setOpen(!open); }}>
          {open ? "Hide rules" : label}
        </HudButton>
      </div>
      {open && (
        <SettingsPanel
          settings={settings}
          readOnly={!isHost}
          gameTypeLocked={!!lobby.competitionContext}
          onChange={onChange}
        />
      )}
    </>
  );
}

function SettingsPanel({
  settings,
  readOnly,
  gameTypeLocked = false,
  onChange,
}: {
  settings: LobbySettings;
  readOnly: boolean;
  gameTypeLocked?: boolean;
  onChange: (settings: LobbySettings) => void;
}) {
  return (
    <Section
      title={readOnly ? "Match settings (host decides)" : "Match settings"}
      bodyClassName="flex flex-col gap-4"
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Turn timer">
          <select
            disabled={readOnly}
            value={settings.turnSeconds}
            onChange={(e) => {
              onChange({ ...settings, turnSeconds: Number(e.target.value) });
            }}
            className="hud-field"
          >
            {[60, 90, 120, 180, 240].map((s) => (
              <option key={s} value={s}>
                {s / 60} min
              </option>
            ))}

            <option value={0}>No time limit</option>
          </select>
        </Field>
        <Field label="Timeout bank">
          <select
            disabled={readOnly}
            value={settings.timeoutBankMs}
            onChange={(e) => {
              onChange({ ...settings, timeoutBankMs: Number(e.target.value) });
            }}
            className="hud-field"
          >
            {[0, 2, 5, 10].map((minutes) => (
              <option key={minutes} value={minutes * 60 * 1000}>
                {minutes} min
              </option>
            ))}
          </select>
        </Field>
      </div>
      <label className="flex items-center justify-between gap-4 font-hud-body text-hud-base text-hud-bone">
        <span>League progression</span>
        <input
          type="checkbox"
          className="hud-check"
          disabled={readOnly}
          checked={settings.progressionEnabled ?? false}
          onChange={(event) => {
            onChange({
              ...settings,
              progressionEnabled: event.target.checked,
            });
          }}
        />
      </label>
      <TeamValueSetting settings={settings} readOnly={readOnly || gameTypeLocked} onChange={onChange} />
      <GameTypeSelector
        label="Game type"
        {...(settings.gameType === undefined
          ? {}
          : { value: settings.gameType })}
        disabled={readOnly || gameTypeLocked}
        onChange={(gameType) => {
          onChange({ ...withVenue(settings, undefined), gameType });
        }}
        venue={settings.venue}
        {...(gameTypeLocked
          ? {}
          : {
              onVenueChange: (venue: Venue | undefined) => {
                onChange(withVenue(settings, venue));
              },
            })}
      />
    </Section>
  );
}

function withVenue(
  settings: LobbySettings,
  venue: Venue | undefined
): LobbySettings {
  const kept: LobbySettings = { ...settings };
  if (venue) kept.venue = venue;
  else delete kept.venue;
  return kept;
}

function ErrorText({ text }: { text: string }) {
  return (
    <Notice tone="bad" role="alert" className="w-full">
      {text}
    </Notice>
  );
}

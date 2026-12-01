import { type ReactNode, useEffect, useMemo, useRef, useState } from "react";
import { Title } from "../componentWarehouse/HudTitle";
import {
  useLocation,
  useNavigate,
  useParams,
  useSearchParams,
} from "react-router-dom";
import {
  Chip,
  EmptyState,
  Eyebrow,
  Field,
  HudButton,
  Notice,
  PageHeader,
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
import { type GameType, isGameType } from "../../../game/variants/gameTypes";
import { teamPlaysGameType } from "../../../game/rules/rosterLegality";
import { GameTypeSelector } from "../common/GameTypeSelector";
import { isVenue, type Venue } from "../../../game/variants/pitchLayouts";
import { gameTypeRules } from "../../../game/variants/gameTypeRules";
import type { TeamValueRange } from "../../../social/teamValueRange";
import { TeamChoice } from "./TeamChoice";
import { TeamValueSetting } from "./TeamValueSetting";
import { useHouseBotTeam } from "../social/useHouseBotTeam";
import { SignInPrompt } from "../menu/SignInGate";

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
  useHouseBotTeam(lobby, myUid);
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

  if (!user) return <SignInPrompt title="Sign in to play online." />;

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
          onBack={() => navigate("/")}
        />
      </JoinOnce>
    );
  }

  if (!lobby) {
    return closed ? (
      <LobbyClosed onBack={() => void navigate("/")} />
    ) : (
      <LobbyLoading busy={busy} error={error} />
    );
  }

  const isHost = user.uid === lobby.hostUid;
  const me = lobby.players[user.uid];
  const opponentUid = isHost ? lobby.guestUid : lobby.hostUid;

  return (
    <PageShell
      width="medium"
      actionBar={
        <LobbyActions
          lobby={lobby}
          isHost={isHost}
          me={me}
          onLeave={() => {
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
          }}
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
      <PageHeader
        title="Match Lobby"
        subtitle={
          lobby.competitionContext
            ? `Competition fixture: ${lobby.competitionContext.fixtureId}`
            : undefined
        }
        actions={
          <p
            data-testid="lobby-code"
            data-code={lobby.code}
            className="flex items-baseline gap-3 rounded-hud border border-hud-gold/40 bg-black/50 px-4 py-2"
          >
            <span className="hud-label text-hud-gold">CODE: </span>
            <span className="font-hud-display text-hud-3xl -mr-[0.3em] tracking-[0.3em] text-hud-gold">
              {lobby.code}
            </span>
          </p>
        }
      />

      <LobbyPlayers
        lobby={lobby}
        isHost={isHost}
        opponentAction={
          opponentUid && (
            <FriendButton me={user.uid} other={opponentUid} friends={friends} />
          )
        }
      />
      {isHost && !lobby.guestUid && !lobby.competitionContext && (
        <>
          <OpenLobbyToggle lobby={lobby} uid={user.uid} />
          <InviteFriendsPanel
            me={user.uid}
            code={lobby.code}
            friends={friends}
          />
        </>
      )}

      <Section title="Your team">
        <TeamPicker
          me={me}
          fixture={!!lobby.fixtureTeams}
          myTeams={myTeams}
          gameType={lobbyGameType(lobby)}
          teamValue={lobby.settings.teamValue}
          onPick={(team) => void selectTeam(lobby.code, user.uid, team)}
        />
      </Section>

      <SettingsPanel
        settings={lobby.settings}
        readOnly={!isHost}
        gameTypeLocked={!!lobby.competitionContext}
        onChange={(settings) => void updateSettings(lobby.code, settings)}
      />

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
  onBack,
}: {
  inbox: ReactNode;
  openGames: ReactNode;
  joinInput: string;
  onJoinInput: (value: string) => void;
  busy: boolean;
  error: string | null;
  onJoin: () => void;
  onBack: () => void;
}) {
  return (
    <PageShell width="narrow" className="flex flex-col justify-center">
      <Panel
        accent="gold"
        className="flex flex-col items-center gap-5 px-6 py-8 text-center"
      >
        <div>
          <Title level="page" as="h1">
            Join Game
          </Title>
        </div>
        {inbox}
        <input
          value={joinInput}
          onChange={(e) => {
            onJoinInput(e.target.value.toUpperCase());
          }}
          placeholder="MATCH CODE"
          maxLength={6}
          aria-label="Match code"
          className="hud-field !w-72 max-w-full text-center !font-hud-display !text-hud-2xl uppercase tracking-[0.3em] indent-[0.3em]"
        />
        <HudButton
          variant="primary"
          size="lg"
          className="w-72 max-w-full"
          disabled={busy || joinInput.trim().length < 6}
          onClick={onJoin}
        >
          Join
        </HudButton>
        {error && <ErrorText text={error} />}
        {openGames}
        <HudButton variant="ghost" onClick={onBack}>
          Back
        </HudButton>
      </Panel>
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

function LobbyClosed({ onBack }: { onBack: () => void }) {
  return (
    <PageShell width="narrow" className="flex flex-col justify-center">
      <EmptyState
        title="This lobby has closed."
        titleAs="p"
        action={
          <HudButton variant="ghost" onClick={onBack}>
            Back to Menu
          </HudButton>
        }
      />
    </PageShell>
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
  const waitingOn = lobbyWaitingOn(lobby, me, isHost);
  const startable = isHost && canStart(lobby);
  return (
    <>
      <HudButton variant="ghost" onClick={onLeave}>
        Leave
      </HudButton>
      {waitingOn.length > 0 && (
        <p className="min-w-0 flex-1 text-center font-hud-body text-hud-sm text-hud-dim">
          Waiting for {waitingOn.join(", ")}
        </p>
      )}
      <div className="flex flex-wrap items-center gap-3">
        <HudButton
          variant={startable || me?.ready ? "secondary" : "primary"}
          size="lg"
          disabled={!me?.team || (!me.ready && !teamFitsLobby(me.team, lobby))}
          onClick={onReady}
        >
          {me?.ready ? "Not ready" : "Ready!"}
        </HudButton>
        {isHost && (
          <HudButton
            variant={startable ? "primary" : "secondary"}
            size="lg"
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
}: {
  lobby: LobbyDoc;
  isHost: boolean;
  opponentAction: ReactNode;
}) {
  return (
    <div className="mb-6 grid gap-4 sm:grid-cols-2">
      <PlayerCard
        label={isHost ? "You (Host)" : "Host"}
        player={lobby.players[lobby.hostUid]}
        action={isHost ? null : opponentAction}
      />
      <PlayerCard
        label={isHost ? "Guest" : "You (Guest)"}
        player={lobby.guestUid ? lobby.players[lobby.guestUid] : null}
        empty={lobby.guestUid ? undefined : "Waiting for opponent…"}
        action={isHost ? opponentAction : null}
      />
    </div>
  );
}

function TeamPicker({
  me,
  fixture,
  myTeams,
  gameType,
  teamValue,
  onPick,
}: {
  me: LobbyPlayer | undefined;
  fixture: boolean;
  myTeams: Team[];
  gameType: GameType;
  teamValue: TeamValueRange | undefined;
  onPick: (team: Team) => void;
}) {
  if (fixture && me?.team)
    return (
      <p className="font-hud-body text-hud-base text-hud-bone">
        {me.team.name} ({me.team.rosterName}) — locked for this fixture
      </p>
    );
  if (myTeams.length === 0)
    return (
      <p className="font-hud-body text-hud-base text-hud-dim">
        No saved teams — build one first.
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

function PlayerCard({
  label,
  player,
  empty,
  action,
}: {
  label: string;
  player: LobbyPlayer | null | undefined;
  empty?: string | undefined;
  action: ReactNode;
}) {
  return (
    <Panel accent={player?.ready ? "good" : "neutral"} className="p-4">
      {player ? (
        <>
          <Title level="card" as="p" className="truncate">
            {player.displayName}
          </Title>
          <p className="truncate font-hud-body text-hud-sm text-hud-dim">
            {label} ·{" "}
            {player.team
              ? `${player.team.name} (${player.team.rosterName})`
              : "No team picked"}
          </p>
          <div className="mt-3 flex flex-wrap items-center gap-3">
            {player.ready ? (
              <Chip tone="good">READY</Chip>
            ) : (
              <Chip>not ready</Chip>
            )}
            {action}
          </div>
        </>
      ) : (
        <>
          <Eyebrow>{label}</Eyebrow>
          <p className="mt-2 font-hud-body text-hud-base text-hud-mute">
            {empty}
          </p>
        </>
      )}
    </Panel>
  );
}

export function SettingsPanel({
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

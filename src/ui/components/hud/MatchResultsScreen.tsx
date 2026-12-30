import { useContext, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { MatchRegistry } from "../../../services/MatchServices";
import type { MatchServices } from "../../../services/MatchServices";
import { type Team } from "../../../types/Team";
import { getActiveOnlineMatch } from "../../../network/OnlineMatch";
import { GameEventNames } from "../../../types/events";
import { clearMatchSave } from "../../../game/persistence/MatchSaveRepository";
import { getCurrentUser } from "../../../firebase/auth";
import { clearActiveMatchCode } from "../../../firebase/lobby";
import { getTeamById, saveTeam } from "../../../game/managers/TeamManager";
import { recordPendingDevelopment } from "../../../game/progression/postMatch";
import { foldMatchSummaryIntoCareers } from "../../../game/progression/careerStats";
import {
  type PlayedGame,
  playedGameFor,
  withPlayedGame,
} from "../../../game/progression/matchHistory";
import {
  keepRecordedResult,
  recordCompetitionFixture,
} from "../../../competition/resultRecording";
import { earnsWinnings, stalledSides } from "../../../game/rules/winnings";
import { carriesInjuries } from "../../../game/rules/injuryRules";
import {
  keepPreMatchInjuries,
  keepPreMatchSquad,
} from "../../../game/rules/leagueRoster";
import { careerCounts } from "../../../game/rules/club";
import { HudButton } from "../componentWarehouse/HudKit";
import {
  LeaveControls,
  type MatchWinnings,
  ResultHeader,
  Scorecard,
} from "./MatchResultsSections";
import { AwardedTouchdowns, MvpAwardCard } from "./MvpAwardCard";
import { MatchAwards } from "./MatchAwards";
import "./matchResults.css";
import { MatchExitContext } from "./matchExit";
import {
  type CompetitionContext,
  type CompetitionDoc,
  type CompetitionFixture,
} from "../../../competition/types";
import { byCodeUnit } from "../../../game/core/order";

interface Props {
  visible: boolean;

  leaveTo?: string;
  fixtureContext?: CompetitionContext;
}

function finishWithMatch(): void {
  if (getActiveOnlineMatch()?.kind !== "online") {
    clearMatchSave();
    return;
  }
  const user = getCurrentUser();
  if (user) void clearActiveMatchCode(user.uid).catch(() => {});
}

function matchKey(
  container: MatchServices | null,
  teamIds: string[],
  fixtureContext?: CompetitionContext
): string {
  if (fixtureContext)
    return `${fixtureContext.competitionId}:${fixtureContext.fixtureId}`;
  const online = getActiveOnlineMatch();
  if (online?.kind === "online") return `online:${online.code}`;
  const seed = container?.rngService.getInitialSeed() ?? 0;
  return `match:${String(seed)}:${[...teamIds].sort(byCodeUnit).join(":")}`;
}

function ownedTeams(teams: Team[]): Team[] {
  const online = getActiveOnlineMatch();
  return online ? teams.filter((team) => team.id === online.myTeamId) : teams;
}

interface DevelopmentRecord {
  key: string;
  friendly: boolean;
  raisedDead: Record<string, string> | undefined;
  leagueFixture: boolean;
}

function recordTeamDevelopment(
  team: Team,
  match: DevelopmentRecord,
  playedIds: ReadonlySet<string>
): void {
  recordPendingDevelopment(
    team,
    match.key,
    match.friendly ? undefined : match.raisedDead?.[team.id],
    { leagueFixture: match.leagueFixture, playedIds }
  );
  keepRecordedResult(team);
  const before = getTeamById(team.id);
  if (!carriesInjuries(team, !match.friendly))
    keepPreMatchInjuries(team, before);
  if (match.friendly) keepPreMatchSquad(team, before);
}

function inLibrary(teams: Team[]): Team[] {
  return teams.filter((team) => getTeamById(team.id) !== undefined);
}

function keptTeams(
  teams: Team[],
  fixtureContext: CompetitionContext | undefined
): Team[] {
  const online = getActiveOnlineMatch();
  if (!online) return teams;
  if (online.kind === "computer") return inLibrary(teams);
  if (!fixtureContext) return ownedTeams(teams);
  return teams.filter(
    (team) =>
      (online.role === "host" && team.id === online.myTeamId) ||
      getTeamById(team.id) !== undefined
  );
}

function postMatchTeams(own: Team[], kept: Team[]): Team[] {
  return getActiveOnlineMatch()?.kind === "online" ? kept : own;
}

type FixtureRecording =
  | { kind: "none" }
  | { kind: "here" }
  | { kind: "elsewhere"; by: string };

function fixtureRecording(
  fixtureContext: CompetitionContext | undefined,
  kept: Team[]
): FixtureRecording {
  if (!fixtureContext) return { kind: "none" };
  if (kept.length > 0) return { kind: "here" };
  return {
    kind: "elsewhere",
    by: getActiveOnlineMatch()?.opponentName ?? "The other coach",
  };
}

function recordingNote(
  recording: FixtureRecording,
  recorded: boolean
): string | null {
  if (recording.kind === "elsewhere")
    return `${recording.by} records this result in the competition.`;
  return recording.kind === "here" && recorded
    ? "Competition fixture result recorded."
    : null;
}

function fixtureSides(
  competition: CompetitionDoc,
  fixture: CompetitionFixture | undefined,
  [gameHome, gameAway]: [string, string]
): { home: string; away: string } {
  const fixtureHome = competition.entrants.find(
    (entrant) => entrant.id === fixture?.homeEntrantId
  )?.teamId;
  return fixtureHome === gameAway
    ? { home: gameAway, away: gameHome }
    : { home: gameHome, away: gameAway };
}

function homeAndAway(
  values: Record<string, number>,
  homeId: string,
  awayId: string
): { home: number; away: number } {
  return { home: values[homeId] ?? 0, away: values[awayId] ?? 0 };
}

export function MatchResultsScreen({
  visible,
  leaveTo = "/",
  fixtureContext,
}: Props) {
  const navigate = useNavigate();
  const exit = useContext(MatchExitContext);
  const container = MatchRegistry.isInitialized()
    ? MatchRegistry.getInstance()
    : null;
  const tracker = container?.matchStats;
  const teamIds = useMemo(
    () =>
      tracker
        ? [...new Set(tracker.summary().players.map((player) => player.teamId))]
        : [],
    [tracker, visible]
  );
  const teams = teamIds
    .map((id) => container?.gameService.getTeam(id))
    .filter((team): team is Team => !!team);
  const progressionEnabled = !!tracker?.progressionEnabled;

  const [nominations, setNominations] = useState<Record<string, string[]>>({});
  const [mvpResults, setMvpResults] = useState<
    Record<string, { playerId: string; roll: number }>
  >({});
  const [confirmed, setConfirmed] = useState(false);
  const [touchdownRecipients, setTouchdownRecipients] = useState<
    Record<string, string>
  >({});
  const [competitionRecorded, setCompetitionRecorded] = useState(false);

  const [winnings, setWinnings] = useState<MatchWinnings | null>(null);
  const [, refresh] = useState(0);
  const [error, setError] = useState("");
  const computerMvpRolled = useRef(new Set<string>());

  const [computerMvpFailed, setComputerMvpFailed] = useState<string[]>([]);
  const [recordingAttempt, setRecordingAttempt] = useState(0);
  const [recordingError, setRecordingError] = useState("");
  const [savingTeams, setSavingTeams] = useState(false);
  const savingTeamsRef = useRef(false);
  const developmentRecorded = useRef(false);

  const playedGames = useRef<Map<string, PlayedGame> | null>(null);

  useEffect(() => {
    if (!visible || !fixtureContext || !container || teamIds.length < 2) return;
    setCompetitionRecorded(false);
    setRecordingError("");
    const game = container.gameService;
    const state = game.getState();
    const [homeId, awayId] = teamIds;
    if (homeId === undefined || awayId === undefined) return;
    const home = game.getTeam(homeId);
    const away = game.getTeam(awayId);
    if (!home || !away) return;
    if (keptTeams([home, away], fixtureContext).length === 0) return;
    let cancelled = false;
    void recordCompetitionFixture({
      context: fixtureContext,
      homeScore: state.score[homeId] ?? 0,
      awayScore: state.score[awayId] ?? 0,
      progressedTeams: { home, away },
      ...(state.result?.penalties && { penalties: homeAndAway(state.result.penalties, homeId, awayId) }),
      options: {
        ...(state.fanFactors && { fanFactors: homeAndAway(state.fanFactors, homeId, awayId) }),
        stalled: stalledSides(state.stallingPlayerIds, home, away),
      },
    })
      .then((competition) => {
        if (cancelled) return;
        const fixture = competition.fixtures.find(
          (entry) => entry.id === fixtureContext.fixtureId
        );
        setCompetitionRecorded(true);
        const saved = fixture?.result?.winnings;
        const sides = fixtureSides(competition, fixture, [homeId, awayId]);
        const recorded = {
          fixtureId: fixtureContext.fixtureId,
          ...(saved && {
            winnings: { [sides.home]: saved.home, [sides.away]: saved.away },
            fanFactors: {
              [sides.home]: saved.fanFactor.home,
              [sides.away]: saved.fanFactor.away,
            },
          }),
        };
        if (recorded.winnings)
          setWinnings({
            gold: recorded.winnings,
            fanFactors: recorded.fanFactors ?? {},
          });
        container.eventBus.emit(
          GameEventNames.CompetitionResultRecorded,
          recorded
        );
      })
      .catch((cause: unknown) => {
        if (!cancelled)
          setRecordingError(
            cause instanceof Error ? cause.message : String(cause)
          );
      });
    return () => {
      cancelled = true;
    };
  }, [visible, fixtureContext, container, teamIds, recordingAttempt]);

  useEffect(() => {
    if (!container || !tracker) return;
    if (tracker.applied) setConfirmed(true);
    const summary = tracker.summary();
    const seeded: Record<string, { playerId: string; roll: number }> = {};
    for (const stats of summary.players) {
      if (stats.mvps > 0)
        seeded[stats.teamId] = { playerId: stats.playerId, roll: -1 };
    }
    if (Object.keys(seeded).length > 0) {
      setMvpResults((previous) => ({ ...seeded, ...previous }));
    }
  }, [container, tracker]);

  useEffect(() => {
    if (!container) return;
    const onMvp = (result: {
      teamId: string;
      playerId: string;
      roll: number;
    }) => {
      setMvpResults((previous) => ({
        ...previous,
        [result.teamId]: result,
      }));
      refresh((value) => value + 1);
    };
    const onTouchdown = () => {
      refresh((value) => value + 1);
    };
    const onCompetitionRecorded = (recorded?: {
      winnings?: Record<string, number>;
      fanFactors?: Record<string, number>;
    }) => {
      if (fixtureContext) return;
      setCompetitionRecorded(true);
      if (recorded?.winnings)
        setWinnings({
          gold: recorded.winnings,
          fanFactors: recorded.fanFactors ?? {},
        });
    };
    container.eventBus.on(GameEventNames.MvpAwarded, onMvp);
    container.eventBus.on(GameEventNames.AwardedTouchdownAssigned, onTouchdown);
    container.eventBus.on(
      GameEventNames.CompetitionResultRecorded,
      onCompetitionRecorded
    );
    return () => {
      container.eventBus.off(GameEventNames.MvpAwarded, onMvp);
      container.eventBus.off(
        GameEventNames.AwardedTouchdownAssigned,
        onTouchdown
      );
      container.eventBus.off(
        GameEventNames.CompetitionResultRecorded,
        onCompetitionRecorded
      );
    };
  }, [container, fixtureContext]);

  useEffect(() => {
    if (!visible || !tracker?.progressionEnabled || tracker.applied) return;
    const online = getActiveOnlineMatch();
    if (online?.kind !== "computer") return;
    const awarded = new Set(
      tracker
        .summary()
        .players.filter((stats) => stats.mvps > 0)
        .map((stats) => stats.teamId)
    );
    for (const teamId of teamIds) {
      if (teamId === online.myTeamId || awarded.has(teamId)) continue;
      if (tracker.getEligibleMvpPlayers(teamId).length === 0) continue;
      if (computerMvpRolled.current.has(teamId)) continue;
      computerMvpRolled.current.add(teamId);
      void online
        .runProgressionCommand({
          type: "award-mvp",
          teamId,
          nominatedPlayerIds: tracker.getEligibleMvpPlayers(teamId).slice(0, 6),
        })
        .then((response) => {
          if (!response.ok) throw new Error(response.reason ?? "MVP rejected");
          refresh((value) => value + 1);
        })
        .catch((cause: unknown) => {
          setComputerMvpFailed((failed) => [...failed, teamId]);
          setError(cause instanceof Error ? cause.message : String(cause));
        });
    }
  }, [visible, tracker, teamIds]);

  if (!visible || !container || !tracker) return null;

  const state = container.gameService.getState();
  const result = state.result;
  const own = ownedTeams(teams);
  const awardTeams = [
    ...own,
    ...teams.filter(
      (team) => computerMvpFailed.includes(team.id) && !own.includes(team)
    ),
  ];
  const tookPart = (team: Team) => tracker.getEligibleMvpPlayers(team.id).length > 0;
  const mvpTeams = awardTeams.filter((team) => tookPart(team));
  const statsSummary = tracker.summary(teams.flatMap((team) => team.players));
  const pendingMvpTeams = teams.filter(
    (team) =>
      tookPart(team) &&
      statsSummary.players.every(
        (stats) => !(stats.teamId === team.id && stats.mvps > 0)
      )
  );
  const kept = keptTeams(teams, fixtureContext);
  const recording = fixtureRecording(fixtureContext, kept);
  const recordingPending = recording.kind === "here" && !competitionRecorded;
  const busy = recordingPending || savingTeams;
  const canExit = (!progressionEnabled || confirmed) && !busy;

  const nomineesFor = (team: Team): string[] => {
    const existing = nominations[team.id];
    if (existing) return existing;
    return tracker.getEligibleMvpPlayers(team.id).slice(0, 6);
  };

  const toggleNominee = (team: Team, playerId: string) => {
    const current = nomineesFor(team);
    const next = current.includes(playerId)
      ? current.filter((id) => id !== playerId)
      : current.length < 6
        ? [...current, playerId]
        : current;
    setNominations((previous) => ({ ...previous, [team.id]: next }));
  };

  const rollMvp = async (team: Team) => {
    try {
      const nominees = nomineesFor(team);
      const online = getActiveOnlineMatch();
      if (online) {
        const response = await online.runProgressionCommand({
          type: "award-mvp",
          teamId: team.id,
          nominatedPlayerIds: nominees,
        });
        if (!response.ok) throw new Error(response.reason ?? "MVP rejected");
        const eventResult = response.events.find(
          (event) => event.name === GameEventNames.MvpAwarded
        )?.data as { playerId: string; roll: number } | undefined;
        if (eventResult) {
          setMvpResults((previous) => ({
            ...previous,
            [team.id]: {
              playerId: eventResult.playerId,
              roll: eventResult.roll,
            },
          }));
        }
      } else {
        const roll = container.rngService.rollDie(nominees.length);
        tracker.awardMvp(team.id, nominees, roll);
      }
      setError("");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    }
  };

  const assignAwardedTouchdown = async (team: Team) => {
    const playerId = touchdownRecipients[team.id];
    if (!playerId) return;
    try {
      const online = getActiveOnlineMatch();
      if (online) {
        const response = await online.runProgressionCommand({
          type: "assign-awarded-touchdown",
          playerId,
        });
        if (!response.ok) {
          throw new Error(response.reason ?? "Touchdown assignment rejected");
        }
      } else {
        tracker.assignAwardedTouchdown(playerId);
      }
      setError("");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    }
  };

  const recordDevelopment = async () => {
    const gameState = container?.gameService.getState();
    const friendly = !state.competition;
    const managed = keptTeams(teams, fixtureContext).filter((team) =>
      careerCounts(team, !friendly || progressionEnabled)
    );
    if (!developmentRecorded.current) {
      const match = {
        key: matchKey(container, teamIds, fixtureContext),
        friendly,
        raisedDead: gameState?.raisedDead,
        leagueFixture: !!gameState?.paysWinnings,
      };
      for (const team of managed) {
        recordTeamDevelopment(
          team,
          match,
          new Set(tracker.getEligibleMvpPlayers(team.id))
        );
      }
      developmentRecorded.current = true;
    }
    for (const team of managed) await saveTeam(team);
  };

  const playedGameEntries = (): Map<string, PlayedGame> => {
    if (playedGames.current) return playedGames.current;
    const entries = new Map<string, PlayedGame>();
    if (tracker && teams.length >= 2) {
      const stats = tracker.summary().players;
      const id = matchKey(container, teamIds, fixtureContext);
      const kind = getActiveOnlineMatch()?.kind ?? "local";
      for (const team of keptTeams(teams, fixtureContext)) {
        const opponent = teams.find((other) => other.id !== team.id);
        if (!opponent) continue;
        entries.set(
          team.id,
          playedGameFor(
            team,
            opponent,
            {
              score: state.score,
              ...(state.result !== undefined && { result: state.result }),
            },
            stats,
            {
              id,
              playedAt: Date.now(),
              kind,
              ...(fixtureContext && { fixture: id }),
            }
          )
        );
      }
    }
    playedGames.current = entries;
    return entries;
  };

  const notePlayedGames = () => {
    for (const team of keptTeams(teams, fixtureContext)) {
      const game = playedGameEntries().get(team.id);
      if (!game) continue;
      const played = withPlayedGame(team, game).playedGames;
      if (played) team.playedGames = played;
      else delete team.playedGames;
    }
  };

  const recordPlayedGames = () => {
    notePlayedGames();
    for (const team of keptTeams(teams, fixtureContext)) {
      const stored = getTeamById(team.id);
      const game = playedGameEntries().get(team.id);
      if (!stored || !game) continue;
      const updated = withPlayedGame(stored, game);
      if (updated !== stored)
        void saveTeam(updated).catch((cause) => {
          console.warn("[MatchResults] played game not saved:", cause);
        });
    }
  };

  const managePostMatchTeam = (): boolean => {
    if (!state.paysWinnings) return false;
    const managed = postMatchTeams(own, keptTeams(teams, fixtureContext)).filter(
      (team) =>
        !team.computerCoached && earnsWinnings(team) && !!getTeamById(team.id)
    );
    const [first, ...next] = managed;
    if (!first) return false;
    const params = new URLSearchParams({ postMatch: "1", returnTo: leaveTo });
    for (const team of next) {
      params.append("nextTeam", team.id);
    }
    for (const team of managed) {
      const gold = winnings?.gold[team.id];
      if (gold !== undefined) params.set(`winnings-${team.id}`, String(gold));
    }
    finishWithMatch();
    navigate(`/build-team/${first.id}?${params}`, { replace: true });
    return true;
  };

  const confirmSpp = async (openManagement = true): Promise<boolean> => {
    if (recordingPending || savingTeamsRef.current) return false;
    savingTeamsRef.current = true;
    setSavingTeams(true);
    try {
      if (!tracker.applied) {
        const concedingTeamId =
          result?.reason === "concession" ? result.concedingTeamId : undefined;
        const finalSummary = tracker.applySpp(teams, concedingTeamId);
        foldMatchSummaryIntoCareers(teams, finalSummary);
      }
      setConfirmed(true);
      notePlayedGames();
      await recordDevelopment();
      recordPlayedGames();
      setError("");
      if (openManagement) managePostMatchTeam();
      return true;
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
      return false;
    } finally {
      savingTeamsRef.current = false;
      setSavingTeams(false);
    }
  };

  const leave = async () => {
    if (!canExit) return;
    if (progressionEnabled && !(await confirmSpp(false))) return;
    recordPlayedGames();
    if (managePostMatchTeam()) {
      return;
    }
    if (exit) {
      exit.leave({ teams, score: state.score, conceding: result?.reason === "concession" ? result.concedingTeamId : undefined });
      return;
    }

    finishWithMatch();
    navigate(leaveTo);
  };

  const awards = progressionEnabled && !confirmed;
  const scorecard = (
    <Scorecard teams={teams} state={state} summary={statsSummary} winnings={winnings} />
  );

  const awardHint = () => {
    const next = pendingMvpTeams.find((team) => mvpTeams.includes(team));
    if (!next) {
      const other = pendingMvpTeams[0];
      return other ? `Waiting for ${other.name} to roll.` : "No MVP rolls left.";
    }
    const required = Math.min(6, tracker.getEligibleMvpPlayers(next.id).length);
    if (nomineesFor(next).length < required)
      return `Choose ${String(required)} nominees for ${next.name}.`;
    return `Roll for ${next.name}.`;
  };

  return (
    <div className="mr-screen font-hud-body" data-testid="match-results" data-pad-region="">
      <ResultHeader teams={teams} state={state} awards={awards} note={recordingNote(recording, competitionRecorded)} />
      {awards ? (
        <MatchAwards
          score={scorecard}
          mvp={mvpTeams.map((team) => (
            <MvpAwardCard
              key={team.id}
              team={team}
              eligibleIds={tracker.getEligibleMvpPlayers(team.id)}
              nominees={nomineesFor(team)}
              mvpResult={mvpResults[team.id]}
              onToggleNominee={(playerId) => { toggleNominee(team, playerId); }}
              onRollMvp={() => void rollMvp(team)}
            />
          ))}
          touchdowns={awardTeams.map((team) => (
            <AwardedTouchdowns
              key={team.id}
              team={team}
              summary={statsSummary}
              recipient={touchdownRecipients[team.id]}
              onChoose={(playerId) => {
                setTouchdownRecipients((previous) => ({
                  ...previous, [team.id]: playerId,
                }));
              }}
              onAssign={() => void assignAwardedTouchdown(team)}
            />
          ))}
        />
      ) : (
        <div className="mr-content hud-scroll">
          {confirmed && <p className="mr-mint mb-2">MVP and SPP confirmed. {exit ? "Choose new skills at the club." : "Finish any pending development in Manage Team."}</p>}
          {scorecard}
        </div>
      )}
      <LeaveControls
        canExit={canExit}
        savingTeams={savingTeams}
        error={error}
        confirmed={confirmed}
        paysWinnings={Boolean(state.paysWinnings) && kept.length > 0}
        leaveTo={leaveTo}
        exitLabel={exit?.label}
        recordingPending={recordingPending}
        recordingError={recordingError}
        onLeave={leave}
        onRetryRecording={() => { setRecordingAttempt((attempt) => attempt + 1); }}
      >
        {awards ? (
          <>
            {!busy && <p role="status">{awardHint()}</p>}
            <HudButton
              variant="primary"
              onClick={() => void confirmSpp()}
              disabled={pendingMvpTeams.length > 0 || busy}
            >
              Confirm and assign SPP
            </HudButton>
          </>
        ) : null}
      </LeaveControls>
    </div>
  );
}

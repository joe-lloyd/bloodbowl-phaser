import { useState, useEffect, useRef } from "react";
import { useLocation, useNavigate, useParams } from "react-router-dom";
import { type Team, type TeamColors, RosterName, createTeam } from "../../../types/Team";
import { validateInsignificant } from "../../../game/rules/insignificant";
import { validateRosterLegality } from "../../../game/rules/rosterLegality";
import { isActiveTeam } from "../../../game/rules/teamLifecycle";
import { canEdit } from "../../../game/rules/teamEditLegality";
import { slidePlayer } from "../../../game/rules/rosterOrder";
import { useFireWithUndo } from "../TeamBuilder/useFireWithUndo";
import { hireWithIdentity } from "../../../game/names/playerIdentity";
import {
  type StaffItem,
  purchase,
  refund,
} from "../../../game/rules/teamPricing";
import { chooseVeteran } from "../../../game/rules/veteran";
import { teamDraftRules } from "../../../game/rules/draftRules";
import { withDraftGameType } from "../../../game/rules/gameTypeChange";
import { type GameType } from "../../../game/variants/gameTypes";
import { type SevensRuleset } from "../../../game/rules/sevensRuleset";
import {
  chooseTeamCaptain,
  hasTeamCaptainRule,
} from "../../../game/rules/teamCaptain";
import {
  chooseFavouredOf,
  chooseLeague,
} from "../../../game/rules/teamAllegiance";
import { getRosterByRosterName } from "../../../data/RosterTemplates";
import * as TeamManager from "../../../game/managers/TeamManager";
import { dehydrateTeam } from "../../../data/persistence/teamPersistence";
import {
  EmptyState,
  HudButton,
  Notice,
  PageShell,
  WithBack,
} from "../componentWarehouse/HudKit";
import { ask, refuse, tell } from "../menu/ask";
import { AvailableHires } from "../TeamBuilder/AvailableHires";
import { AdvancementModePanel } from "../TeamBuilder/AdvancementModePanel";
import { TeamBuilderActionBar } from "../TeamBuilder/TeamBuilderActionBar";
import { PostMatchSection } from "../TeamBuilder/PostMatchSection";
import { MainChoicesSection } from "../TeamBuilder/MainChoicesSection";
import { TeamDetailsSection } from "../TeamBuilder/TeamDetailsSection";
import { STARTING_COLORS } from "../TeamBuilder/teamPalette";
import {
  DraftInducementsSection,
  SidelineStaffSection,
} from "../TeamBuilder/SidelineStaffSection";
import {
  type FavouredOfRule,
  League,
  lockAdvancementMode,
} from "../../../types/Team";
import { mustAdvance } from "../../../game/progression/progression";
import {
  clearUnneededExpensiveMistakes,
  describeExpensiveMistakes,
  resolveExpensiveMistakes,
  rollsForExpensiveMistakes,
  stepsBeforeExpensiveMistakes,
} from "../../../game/rules/expensiveMistakes";
import { RNGService } from "../../../services/rng/RNGService";
import { NewTeamPicker } from "../TeamBuilder/RosterPicker";
import { TeamEditor } from "../TeamBuilder/TeamEditor";
import { useRosterStep } from "../TeamBuilder/useRosterStep";
import { TeamStatsOverview } from "../TeamManagement/TeamStatsOverview";
import { EditorJump, SectionLink } from "../TeamBuilder/EditorJump";
import { EmblemSvg } from "../common/EmblemSvg";
import { startingEmblem } from "../TeamBuilder/emblemChoices";
import { useMediaQuery } from "../../hooks/useMediaQuery";
import {
  isTeamSaving,
  onTeamSaveSettled,
  useTeamSaving,
} from "../../hooks/teamSaveLock";
import { PendingDevelopmentPanel } from "../TeamManagement/PendingDevelopmentPanel";
import { homeLeagueOf } from "../../../competition/homeLeague";
import { TeamRoster } from "../TeamBuilder/TeamRoster";
import { TeamLibraryUnavailable } from "../TeamManagement/TeamLibraryUnavailable";

const CHANGE_RACE = {
  title: "Change race?",
  body: "This clears your roster.",
  yes: "Change race",
  no: "Keep this race",
};

function freshTeam(race: RosterName, colors: TeamColors, previous?: Team): Team {
  const team = createTeam(
    previous?.name ?? "New Team",
    race,
    colors,
    getRosterByRosterName(race).rerollCost,
    teamDraftRules(previous ?? {}).budget
  );
  if (previous?.gameType !== undefined) team.gameType = previous.gameType;
  if (previous?.draftRuleset !== undefined)
    team.draftRuleset = previous.draftRuleset;
  return team;
}

function snapshotOf(team: Team): string {
  return JSON.stringify(dehydrateTeam(team));
}

function isStored(current: Team): boolean {
  const stored = TeamManager.loadTeams().find((t) => t.id === current.id);
  return !!stored && snapshotOf(stored) === snapshotOf(current);
}

function persistTeam(toSave: Team) {
  lockAdvancementMode(toSave);

  const teams = TeamManager.loadTeams();
  const existingIndex = teams.findIndex((t) => t.id === toSave.id);

  if (existingIndex === -1) {
    teams.push(toSave);
  } else {
    teams[existingIndex] = toSave;
  }

  return TeamManager.saveTeams(teams);
}

function restoreAdvancementLock(
  team: Team,
  wasLocked: Team["advancementModeLocked"]
): void {
  if (wasLocked) team.advancementModeLocked = wasLocked;
  else delete team.advancementModeLocked;
}

function developmentPending(team: Team): boolean {
  return (
    stepsBeforeExpensiveMistakes(team) > 0 || team.players.some((element) => mustAdvance(element))
  );
}

function hasPendingExpensiveMistakes(team: Team): boolean {
  return (
    !!team.pendingDevelopment?.some(
      (entry) => entry.kind === "expensive-mistakes"
    ) && rollsForExpensiveMistakes(team.treasury)
  );
}

function rollExpensiveMistakes(team: Team): string[] {
  const results: string[] = [];
  if (stepsBeforeExpensiveMistakes(team) > 0) return results;
  const rng = new RNGService(Date.now());
  const pendingSnapshot = [...(team.pendingDevelopment ?? [])];
  for (const entry of pendingSnapshot) {
    if (entry.kind !== "expensive-mistakes") continue;
    results.push(
      describeExpensiveMistakes(resolveExpensiveMistakes(team, entry, rng))
    );
  }
  return results;
}

function readSearch(search: string, teamId = "") {
  const searchParams = new URLSearchParams(search);
  const returnTo = searchParams.get("returnTo") ?? "";
  return {
    searchParams,
    postMatch: searchParams.get("postMatch") === "1",
    requested: /^\/(leagues|clubs)\/[^/?#]+$/.test(returnTo)
      ? returnTo
      : undefined,
    matchWinnings: searchParams.get(`winnings-${teamId}`),
  };
}

function returnLabelFor(destination: string): string {
  if (destination === "/clubs") return "Back to Clubs";
  if (destination.startsWith("/clubs/")) return "Back to the club";
  if (destination.startsWith("/leagues/")) return "Back to the league";
  return "Back to Teams";
}

type TeamPendingView = "loading" | "missing" | "failed";

function TeamPending({
  view,
  onBack,
  backLabel,
}: {
  view: TeamPendingView;
  onBack: () => void;
  backLabel: string;
}) {
  if (view === "loading") {
    return (
      <PageShell>
        <p className="hud-label">Loading team...</p>
      </PageShell>
    );
  }
  if (view === "failed") {
    return (
      <PageShell width="narrow" className="flex flex-col justify-center">
        <TeamLibraryUnavailable
          action={
            <HudButton variant="ghost" onClick={onBack}>
              {backLabel}
            </HudButton>
          }
        />
      </PageShell>
    );
  }
  return (
    <PageShell width="narrow" className="flex flex-col justify-center">
      <EmptyState
        title="Team not found"
        titleAs="h2"
        action={
          <HudButton variant="ghost" onClick={onBack}>
            {backLabel}
          </HudButton>
        }
      >
        No saved team has this ID. It may have been deleted, or saved while
        signed in to another account.
      </EmptyState>
    </PageShell>
  );
}

export function TeamBuilder() {
  const [team, setTeam] = useState<Team | null>(null);
  const firing = useFireWithUndo(team, setTeam);

  const [pendingView, setPendingView] = useState<TeamPendingView>("loading");
  const [selectedRace, setSelectedRace] = useState<RosterName>(
    RosterName.AMAZON
  );
  const [selectedColors, setSelectedColors] = useState<TeamColors>(STARTING_COLORS);

  const compact = useMediaQuery("(max-width: 1119px)");
  const navigate = useNavigate();
  const { teamId } = useParams<{ teamId: string }>();
  const { search } = useLocation();
  const rosterStep = useRosterStep(teamId);
  const { searchParams, postMatch, requested, matchWinnings } = readSearch(
    search,
    teamId
  );
  const destination = requested ?? (team?.club ? "/clubs" : "/build-team");

  const returnLabel = returnLabelFor(destination);
  const [completion, setCompletion] = useState("");
  const [saveError, setSaveError] = useState("");
  const [savingTeam, setSaving] = useState(false);
  const developmentSaving = useTeamSaving();
  const saving = savingTeam || developmentSaving;
  const saveInFlight = useRef(false);

  const savedSnapshot = useRef<string | null>(null);

  useEffect(() => {
    setCompletion("");
    setSaveError("");
    setPendingView("loading");
    if (teamId) {
      savedSnapshot.current = null;
      setTeam(null);
      const loadRequestedTeam = (): boolean => {
        const status = TeamManager.getTeamLibraryStatus();
        if (status !== "loaded") {
          setPendingView(status);
          return false;
        }
        if (isTeamSaving()) return false;
        const existingTeam = TeamManager.loadTeams().find(
          (t) => t.id === teamId
        );
        if (!existingTeam) {
          setPendingView("missing");
          return false;
        }
        savedSnapshot.current = snapshotOf(existingTeam);
        setTeam(existingTeam);
        setSelectedRace(existingTeam.rosterName);
        setSelectedColors(existingTeam.colors);
        rosterStep.setChosen(true);
        return true;
      };
      if (loadRequestedTeam()) return;
      const stops: (() => void)[] = [];
      const stopWaiting = () => {
        for (const stop of stops) {
          stop();
        }
      };
      const retry = () => {
        if (loadRequestedTeam()) stopWaiting();
      };
      stops.push(
        TeamManager.onTeamRepositoryChanged(retry),
        onTeamSaveSettled(retry)
      );
      return stopWaiting;
    }

    savedSnapshot.current = null;
    rosterStep.setChosen(false);
    setTeam(freshTeam(selectedRace, selectedColors));
    return;
  }, [teamId]);

  const handleRaceChange = async (race: RosterName) => {
    if (!team) return;

    const decision = canEdit(team, { type: "change-roster-type" });
    if (!decision.allowed) {
      refuse(decision.reason);
      return;
    }

    const clears = team.players.length > 0;
    if (clears && !(await ask(CHANGE_RACE))) return;

    setSelectedRace(race);
    setTeam(freshTeam(race, selectedColors, team));
  };

  const handleFirstRoster = (
    race: RosterName,
    gameType: GameType,
    ruleset: SevensRuleset
  ) => {
    if (!team) return;
    const draft = freshTeam(race, selectedColors, withDraftGameType(team, gameType));
    if (gameType === "sevens") draft.draftRuleset = ruleset;
    setSelectedRace(race);
    setTeam(draft);
    rosterStep.choose();
  };

  const handleColorsChange = (colors: TeamColors) => {
    setSelectedColors(colors);
    if (team) setTeam({ ...team, colors });
  };

  const handleHirePlayer = (positionName: string) => {
    if (!team) return;

    const hireDecision = canEdit(team, { type: "hire-player" });
    if (!hireDecision.allowed) {
      refuse(hireDecision.reason);
      return;
    }

    const roster = getRosterByRosterName(selectedRace);
    const template = roster.playerTemplates.find(
      (p) => p.positionName === positionName
    );
    if (!template) return;

    const hired = hireWithIdentity(team, template);
    if (hired.amount == null) {
      refuse(hired.reason ?? "This player cannot be hired.");
      return;
    }
    setTeam({ ...team });
  };

  const handleChooseVeteran = (playerId: string) => {
    if (!team) return;
    const decision = chooseVeteran(team, playerId);
    if (!decision.allowed) {
      refuse(decision.reason);
      return;
    }
    setTeam({ ...team });
  };

  const handleChooseTeamCaptain = (playerId: string) => {
    if (!team) return;
    const decision = chooseTeamCaptain(team, playerId);
    if (!decision.allowed) {
      refuse(decision.reason);
      return;
    }
    setTeam({ ...team, players: [...team.players] });
  };

  const handleChooseLeague = (league: League) => {
    if (!team) return;
    const next = { ...team };
    const decision = chooseLeague(next, league);
    if (!decision.allowed) {
      refuse(decision.reason);
      return;
    }
    setTeam(next);
  };

  const handleChooseFavouredOf = (alignment: FavouredOfRule) => {
    if (!team) return;
    const next = { ...team };
    const decision = chooseFavouredOf(next, alignment);
    if (!decision.allowed) {
      refuse(decision.reason);
      return;
    }
    setTeam(next);
  };

  const handleReorderPlayers = (sourceSlot: number, targetSlot: number) => {
    if (!team || isTeamSaving()) return;
    setTeam({ ...team, players: slidePlayer(team, sourceSlot, targetSlot) });
  };

  const staffChange =
    (change: typeof purchase | typeof refund) => (item: StaffItem) => {
      if (!team) return;
      const result = change(team, item);
      if (result.amount == null) {
        refuse(result.reason);
        return;
      }
      setTeam({ ...team });
    };
  const handleBuy = staffChange(purchase);
  const handleRefund = staffChange(refund);

  const rosterViolations = (): string[] => {
    if (!team) return [];
    const messages: string[] = [];
    const insignificantError = validateInsignificant(
      team.players,
      team.draftRuleset
    );
    if (insignificantError) messages.push(insignificantError);
    const roster = getRosterByRosterName(team.rosterName);
    messages.push(...validateRosterLegality(team, roster).map((v) => v.detail));
    return messages;
  };

  const leaveAfterSave = () => {
    const [nextTeam, ...remaining] = searchParams.getAll("nextTeam");
    if (postMatch && nextTeam) {
      searchParams.delete("nextTeam");
      for (const id of remaining) {
        searchParams.append("nextTeam", id);
      }
      navigate(`/build-team/${encodeURIComponent(nextTeam)}?${searchParams}`, {
        replace: true,
      });
    } else {
      navigate(destination, { replace: postMatch });
    }
  };

  const handleSave = async () => {
    if (!team || saveInFlight.current) return;
    clearUnneededExpensiveMistakes(team);
    if (postMatch && developmentPending(team)) return;
    const results = rollExpensiveMistakes(team);
    setTeam({ ...team });
    if (results.length > 0) setCompletion(results.join(" "));
    saveInFlight.current = true;
    setSaving(true);
    try {
      await persistTeam(team);
      if (!isStored(team)) {
        setSaveError(
          "Your team could not be saved. Your changes are still here. Try saving again."
        );
        return;
      }
      savedSnapshot.current = snapshotOf(team);
      setSaveError("");
      if (results.length === 0) leaveAfterSave();
    } catch (cause) {
      setSaveError(
        `Your team could not be saved. ${cause instanceof Error ? cause.message : String(cause)}. Retry saving to continue.`
      );
    } finally {
      saveInFlight.current = false;
      setSaving(false);
    }
  };

  const saveBeforeLeaving = async (
    current: Team,
    place: string
  ): Promise<boolean> => {
    if (
      !postMatch &&
      !(await ask({
        title: "Save this team first?",
        body: `Opening ${place} saves your changes to this team.`,
        yes: "Save and open",
        no: "Stay here",
      }))
    ) {
      return false;
    }
    const wasLocked = current.advancementModeLocked;
    saveInFlight.current = true;
    setSaving(true);
    try {
      await persistTeam(current);
    } catch (cause) {
      restoreAdvancementLock(current, wasLocked);
      setTeam({ ...current });
      void tell(
        "Your changes could not be saved",
        `So ${place} was not opened. Your edits are still here. ${cause instanceof Error ? cause.message : String(cause)}`
      );
      return false;
    } finally {
      saveInFlight.current = false;
      setSaving(false);
    }

    if (!isStored(current)) {
      restoreAdvancementLock(current, wasLocked);
      setTeam({ ...current });
      void tell(
        "Your changes could not be saved",
        `So ${place} was not opened. Your edits are still here.`
      );
      return false;
    }
    savedSnapshot.current = snapshotOf(current);
    return true;
  };

  const leaveSaved = async (path: string, place: string) => {
    if (!team || saveInFlight.current || isTeamSaving()) return;
    if (
      savedSnapshot.current !== snapshotOf(team) &&
      !(await saveBeforeLeaving(team, place))
    ) {
      return;
    }
    navigate(path);
  };

  const handleOpenPlayer = (playerId: string) =>
    void leaveSaved(
      `/build-team/${team?.id ?? ""}/player/${playerId}${search}`,
      "the player"
    );

  const leave = rosterStep.leave(destination, returnLabel);

  const handleBack = () => {
    void navigate(leave.to);
  };

  if (!team) {
    return (
      <TeamPending
        view={pendingView}
        onBack={handleBack}
        backLabel={returnLabel}
      />
    );
  }

  if (rosterStep.picking) {
    return (
      <NewTeamPicker
        onChoose={handleFirstRoster}
        back={{ label: returnLabel, onClick: handleBack }}
      />
    );
  }

  const roster = getRosterByRosterName(selectedRace);
  const active = isActiveTeam(team);
  const violations = rosterViolations();
  const waitingForDevelopment = postMatch && developmentPending(team);
  const pendingMistakes = hasPendingExpensiveMistakes(team);

  const handleApothecaryToggle = () => {
    if (team.apothecary) handleRefund({ type: "apothecary" });
    else handleBuy({ type: "apothecary" });
  };

  const stats = (
    <div className="mn-editor-totals">
      <TeamStatsOverview team={team} />
      <EditorJump club={Boolean(team.club)} />
    </div>
  );
  return (
    <PageShell className="mn-editor" actionBar={compact && stats}>
      <header className="mn-library-head">
        <WithBack
          back={
            postMatch || completion
              ? undefined
              : {
                  label: leave.label,
                  onClick: () => {
                    if (!saving) handleBack();
                  },
                }
          }
        >
          <div className="flex min-w-0 items-center gap-2">
            <SectionLink to="Logo">
              <EmblemSvg emblem={team.emblem ?? startingEmblem(team.name)} colors={team.colors} height={60} label="Edit team logo" />
            </SectionLink>
            <h1>{team.name.trim() || team.rosterName}</h1>
          </div>
        </WithBack>
        <div className="mn-editor-actions">
          {!compact && stats}
          {team.club && (
            <HudButton
              onClick={() => void leaveSaved(`/clubs/${team.id}/season`, "the club league")}
              disabled={saving}
            >
              Season {homeLeagueOf(team).season}
            </HudButton>
          )}
          <TeamBuilderActionBar
            team={team}
            postMatch={postMatch}
            completion={completion}
            saving={saving}
            saveError={saveError}
            waitingForDevelopment={waitingForDevelopment}
            pendingMistakes={pendingMistakes}
            incomplete={violations.length > 0}
            hasNextTeam={searchParams.has("nextTeam")}
            onSave={() => void handleSave()}
          />
        </div>
      </header>
      <PostMatchSection
        postMatch={postMatch}
        pendingMistakes={pendingMistakes}
        completion={completion}
        matchWinnings={matchWinnings}
        waitingForDevelopment={waitingForDevelopment}
      />
      {saveError && (
        <Notice tone="bad" role="alert" className="mb-4">
          {saveError}
        </Notice>
      )}
      <TeamEditor
        key={teamId}
        team={team}
        onChange={setTeam}
        disabled={!!completion || saving}
        violations={violations}
        onOpenPlayer={handleOpenPlayer}
        onOpenCompetition={(path) => void leaveSaved(path, "the competition")}
        pending={
          <PendingDevelopmentPanel
            team={team}
            showExpensiveMistakes={false}
            onOpenPlayer={handleOpenPlayer}
            onChange={(updated) => {
              savedSnapshot.current = snapshotOf(updated);
              setTeam(updated);
            }}
          />
        }
        players={
          <>
            <TeamRoster
              team={team}
              onFirePlayer={firing.fire}
              onReorderPlayers={handleReorderPlayers}
              onOpenPlayer={handleOpenPlayer}
              onChooseVeteran={
                active || !teamDraftRules(team).veteran
                  ? undefined
                  : handleChooseVeteran
              }
              onChooseTeamCaptain={
                !active && hasTeamCaptainRule(team)
                  ? handleChooseTeamCaptain
                  : undefined
              }
            />
            <AdvancementModePanel team={team} roster={roster} onChange={setTeam} />
          </>
        }
        hire={
          <AvailableHires team={team} roster={roster} onHirePlayer={handleHirePlayer} />
        }
        staff={
          <>
            <SidelineStaffSection
              team={team}
              active={active}
              onBuy={handleBuy}
              onRefund={handleRefund}
              onApothecaryToggle={handleApothecaryToggle}
            />

            <DraftInducementsSection
              team={team}
              onBuy={handleBuy}
              onRefund={handleRefund}
            />
          </>
        }
        details={
          <>
            <TeamDetailsSection
              team={team}
              active={active}
              onChange={setTeam}
              onColorsChange={handleColorsChange}
              onChooseLeague={handleChooseLeague}
              onChooseFavouredOf={handleChooseFavouredOf}
            />
            {!(postMatch || completion) && (
              <MainChoicesSection
                team={team}
                selectedRace={selectedRace}
                active={active}
                saving={saving}
                onRaceChange={(race) => void handleRaceChange(race)}
                onChange={setTeam}
              />
            )}
          </>
        }
      />
      {firing.toast}
    </PageShell>
  );
}

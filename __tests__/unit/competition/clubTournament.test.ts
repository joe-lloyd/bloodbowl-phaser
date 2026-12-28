import { beforeEach, describe, expect, it } from "vitest";

import { createCompetition } from "../../../src/competition/create";
import { fixtureContext } from "../../../src/competition/fixtureContext";
import { getCompetition } from "../../../src/competition/repository";
import {
  closeWalkovers,
  keepRecordedResult,
  recordCompetitionFixture,
  releaseFinishedEntrant,
} from "../../../src/competition/resultRecording";
import { releaseFinishedEntries } from "../../../src/competition/teamLocks";
import { getComputerTeamTemplates } from "../../../src/competition/computerTeamTemplates";
import type { CompetitionDoc } from "../../../src/competition/types";
import { deleteTeam, getTeamById, saveTeam } from "../../../src/game/managers/TeamManager";
import type { PlayerAdvancement } from "../../../src/types/Player";
import { type Team, calculateTeamValue } from "../../../src/types/Team";
import { fixtureValue } from "../../../src/testing/fixtureValue";
import { newHumanClub } from "../../utils/human-club";
import { cup, smallLeague } from "../../utils/smallCompetitions";

const SKILLS = ["Block", "Dauntless", "Fend", "Pro", "Tackle", "Wrestle"];

const skill = (name: string): PlayerAdvancement => ({
  id: `adv-${name}`,
  type: "primary-skill",
  name,
  sppCost: 6,
  valueIncrease: 20_000,
});

async function starClub(): Promise<Team> {
  const club = newHumanClub();
  const star = fixtureValue(club.players[1]);
  star.advancements = SKILLS.map((name) => skill(name));
  star.teamValue = 1_200_000;
  club.treasury = 2_000_000;
  await saveTeam(club);
  return club;
}

async function knockout(club: Team): Promise<CompetitionDoc> {
  const templates = getComputerTeamTemplates().slice(0, 3);
  return createCompetition({
    type: "tournament",
    format: "single-elimination",
    name: "Altdorf Cup",
    organizerUid: null,
    entrants: [
      { team: club, ownerUid: null },
      ...templates.map((template) => ({ computerTemplateId: template.id })),
    ],
  });
}

async function playOut(id: string, clubId: string): Promise<CompetitionDoc> {
  for (let guard = 0; guard < 10; guard++) {
    const tournament = fixtureValue(await getCompetition("tournament", id));
    const [fixture] = tournament.fixtures
      .filter((candidate) => candidate.status === "ready")
      .sort((a, b) => a.round - b.round);
    if (!fixture) return tournament;
    const home = tournament.entrants.find((entrant) => entrant.id === fixture.homeEntrantId);
    const clubAway = home?.teamId !== clubId && fixture.awayEntrantId !== null &&
      tournament.entrants.find((entrant) => entrant.id === fixture.awayEntrantId)?.teamId === clubId;
    await recordCompetitionFixture({
      context: fixtureContext({ competition: tournament, fixtureId: fixture.id, playedVia: "reported" }),
      homeScore: clubAway ? 0 : 2,
      awayScore: clubAway ? 2 : 0,
    });
  }
  throw new Error("The tournament did not finish.");
}

const offersOf = (team: Team) =>
  (team.pendingDevelopment ?? []).filter((entry) => entry.kind === "drafted-player-offer");

const scoutedCount = (team: Team) => offersOf(team).length + (team.draftHistory?.length ?? 0);

describe("a club's tournament against computer teams", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it("has no team value cap and ends with one scouting roll for the club", async () => {
    const club = await starClub();
    expect(calculateTeamValue(club)).toBeGreaterThan(1_200_000);
    const tournament = await knockout(club);

    const finished = await playOut(tournament.id, club.id);
    expect(finished.status).toBe("complete");
    const after = fixtureValue(getTeamById(club.id));
    expect(after.activeCompetitionId).toBeUndefined();
    expect(offersOf(after).map((offer) => offer.matchId)).toEqual([`tournament-${tournament.id}`]);

    await closeWalkovers(finished);
    expect(offersOf(fixtureValue(getTeamById(club.id)))).toHaveLength(1);
  });

  it.each<{ after: string; finished: (id: string) => CompetitionDoc; scouted: number }>([
    { after: "its own tournament", finished: (id) => ({ ...cup(["a", "b"]), id }), scouted: 1 },
    { after: "play-offs", finished: (id) => ({ ...cup(["a", "b"]), id, playOffs: true }), scouted: 0 },
    { after: "a league", finished: (id) => ({ ...smallLeague(["a", "b"], { win: 3, draw: 1, loss: 0 }), id }), scouted: 0 },
    { after: "a tournament that no longer holds it", finished: () => cup(["a", "b"]), scouted: 0 },
  ])("rolls for scouts $scouted times after $after", async ({ finished, scouted }) => {
    const club = await starClub();
    const tournament = await knockout(club);
    await releaseFinishedEntrant(club.id, finished(tournament.id));
    expect(scoutedCount(fixtureValue(getTeamById(club.id)))).toBe(scouted);
  });

  it.each([
    ["keeps the offer", 2_000_000, true],
    ["keeps the scouted player gone", 0, false],
  ])("%s when the results screen saves the final's team", async (_label, treasury, starKept) => {
    const club = await starClub();
    const tournament = await knockout(club);
    const inFinal = fixtureValue(getTeamById(club.id));
    inFinal.treasury = treasury;
    await saveTeam(inFinal);
    const star = fixtureValue(inFinal.players[1]).id;
    const matchCopy = structuredClone(inFinal);

    await playOut(tournament.id, club.id);
    keepRecordedResult(matchCopy);
    await saveTeam(matchCopy);

    const saved = fixtureValue(getTeamById(club.id));
    expect(scoutedCount(saved)).toBe(1);
    expect(saved.players.some((player) => player.id === star)).toBe(starKept);
    expect(saved.activeCompetitionId).toBeUndefined();
  });

  it("scouts a club whose owner was away when the tournament finished", async () => {
    const club = await starClub();
    const tournament = await knockout(club);
    const away = fixtureValue(getTeamById(club.id));
    await deleteTeam(club.id);

    await playOut(tournament.id, club.id);
    await saveTeam(away);
    await releaseFinishedEntries();
    await releaseFinishedEntries();

    const back = fixtureValue(getTeamById(club.id));
    expect(back.activeCompetitionId).toBeUndefined();
    expect(offersOf(back).map((offer) => offer.matchId)).toEqual([`tournament-${tournament.id}`]);
  });
});

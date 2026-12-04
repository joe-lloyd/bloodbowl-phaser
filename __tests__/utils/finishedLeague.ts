import { createCompetition } from "../../src/competition/create";
import { computeStandings, generateRoundRobin, placeSemiFinalLosers } from "../../src/competition/logic";
import { createComputerTeamFromTemplate } from "../../src/competition/computerTeamTemplates";
import { fixtureContext } from "../../src/competition/fixtureContext";
import { getCompetition, saveCompetition, updateCompetition } from "../../src/competition/repository";
import { recordCompetitionFixture } from "../../src/competition/resultRecording";
import type { CompetitionDoc, CompetitionEntrant, CompetitionType, LeagueDoc } from "../../src/competition/types";
import { getTeamById, saveTeam } from "../../src/game/managers/TeamManager";
import { fixtureValue } from "../../src/testing/fixtureValue";
import type { Team } from "../../src/types/Team";

export const seeded = () => 0.5;

async function humanTeam(templateId: string, name: string): Promise<Team> {
  const team = createComputerTeamFromTemplate(templateId, {});
  delete team.computerCoached;
  team.name = name;
  await saveTeam(team);
  return team;
}

function clearPostGame(teamId: string): Promise<void> {
  const team = fixtureValue(getTeamById(teamId));
  team.pendingDevelopment = [];
  return saveTeam(team);
}

export async function playOutCompetition(type: CompetitionType, id: string): Promise<CompetitionDoc> {
  for (let guard = 0; guard < 40; guard++) {
    const current = fixtureValue(await getCompetition(type, id));
    const fixture = current.fixtures.find((candidate) => candidate.status === "ready");
    if (!fixture) return current;
    await recordCompetitionFixture({
      context: fixtureContext({ competition: current, fixtureId: fixture.id, playedVia: "reported" }),
      homeScore: 1,
      awayScore: 0,
    });
    for (const entrant of current.entrants) await clearPostGame(entrant.teamId);
    await updateCompetition(type, id, placeSemiFinalLosers);
  }
  throw new Error("The competition did not finish.");
}

async function playOut(league: LeagueDoc): Promise<LeagueDoc> {
  const finished = await playOutCompetition("league", league.id);
  return finished.type === "league" ? finished : league;
}

export async function finishedLeague() {
  const anvils = await humanTeam("human-reroll-mix-roster", "Altdorf Anvils");
  const tusks = await humanTeam("orc-reroll-roster", "Gutrot Tusks");
  const created = await createCompetition({
    type: "league",
    name: "Reikland League",
    organizerUid: null,
    entrants: [
      { team: anvils, ownerUid: null },
      { team: tusks, ownerUid: null },
      { computerTemplateId: "human-reroll-mix-roster" },
      { computerTemplateId: "orc-reroll-roster" },
    ],
  });
  if (created.type !== "league") throw new Error("not a league");
  const league = await playOut(created);
  return { league, anvils, tusks };
}

export const ORGANIZER = "organizer-uid";
const COACHES = ["amy-uid", "bob-uid"] as const;

async function libraryTeam(templateId: string, name: string, computer = false): Promise<Team> {
  const made = createComputerTeamFromTemplate(templateId, {});
  if (!computer) delete made.computerCoached;
  made.name = name;
  await saveTeam(made);
  return made;
}

function entrantId(made: Team, ownerUid: string): string {
  if (made.computerCoached) return `computer:${made.id}`;
  return ownerUid === ORGANIZER ? `own:${made.id}` : `coach:${ownerUid}:${made.id}`;
}

function entrant(made: Team, ownerUid: string, seed: number): CompetitionEntrant {
  const id = entrantId(made, ownerUid);
  return {
    id,
    teamId: made.id,
    ownerUid,
    coachUid: ownerUid,
    name: made.name,
    rosterName: made.rosterName,
    seed,
    ...(made.computerCoached && { computerCoached: true as const }),
  };
}

export async function finishedOnlineLeague() {
  const own = await libraryTeam("human-reroll-mix-roster", "Organizer Oaks");
  const amy = await libraryTeam("orc-reroll-roster", "Amy Axes");
  const bob = await libraryTeam("human-reroll-mix-roster", "Bob Bashers");
  const bot = await libraryTeam("orc-reroll-roster", "Computer Crushers", true);
  const entrants = [
    entrant(own, ORGANIZER, 1),
    entrant(amy, "amy-uid", 2),
    entrant(bob, "bob-uid", 3),
    entrant(bot, ORGANIZER, 4),
  ];
  const fixtures = generateRoundRobin(entrants).map((fixture) => ({
    ...fixture,
    status: "complete" as const,
    result: { homeScore: 1, awayScore: 0, completedAt: 1 },
  }));
  const league: LeagueDoc = {
    id: "online-league",
    type: "league",
    name: "Online Cup",
    organizerUid: ORGANIZER,
    participantUids: [...COACHES],
    status: "complete",
    entrants,
    fixtures,
    standings: computeStandings(entrants, fixtures),
    points: { win: 3, draw: 1, loss: 0 },
    createdAt: 1,
    updatedAt: 1,
    online: { places: 4, listed: true, roundDays: 7, computerGames: "simulate", startedAt: 1 },
  };
  await saveCompetition(league);
  return { league, own, amy, bob, bot };
}

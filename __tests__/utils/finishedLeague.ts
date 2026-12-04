import { createCompetition } from "../../src/competition/create";
import { createComputerTeamFromTemplate } from "../../src/competition/computerTeamTemplates";
import { fixtureContext } from "../../src/competition/fixtureContext";
import { getCompetition } from "../../src/competition/repository";
import { recordCompetitionFixture } from "../../src/competition/resultRecording";
import type { LeagueDoc } from "../../src/competition/types";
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

async function playOut(league: LeagueDoc): Promise<LeagueDoc> {
  for (let guard = 0; guard < 40; guard++) {
    const current = fixtureValue(await getCompetition("league", league.id));
    const fixture = current.fixtures.find((candidate) => candidate.status === "ready");
    if (!fixture) return current.type === "league" ? current : league;
    await recordCompetitionFixture({
      context: fixtureContext({ competition: current, fixtureId: fixture.id, playedVia: "reported" }),
      homeScore: 1,
      awayScore: 0,
    });
    for (const entrant of current.entrants) await clearPostGame(entrant.teamId);
  }
  throw new Error("The league did not finish.");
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


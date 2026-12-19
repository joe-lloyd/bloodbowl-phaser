import { afterAll, beforeAll, beforeEach, expect, it, vi } from "vitest";
import {
  as,
  closeEmulatorApps,
  PERMISSION_DENIED,
  loadRules,
  uniqueUid,
} from "./emulator";

const { firestoreMock, authMock } = await vi.hoisted(() => import("../utils/firebaseRulesMocks"));
vi.mock("firebase/firestore", firestoreMock);
vi.mock("firebase/auth", authMock);

import {
  createComputerTeamFromTemplate,
  getComputerTeamTemplates,
} from "../../src/competition/computerTeamTemplates";
import {
  enterCompetition,
  leaveCompetition,
  openOnlineCompetition,
  startOnlineCompetition,
} from "../../src/competition/online";
import {
  getCompetition,
  listOpenCompetitions,
  updateCompetition,
} from "../../src/competition/repository";
import type {
  CompetitionDoc,
  CompetitionEntrant,
  OffSeasonRedrafts,
} from "../../src/competition/types";
import { acceptFriend, requestFriend } from "../../src/firebase/friends";
import {
  sendCompetitionInvite,
  sendFixtureInvite,
} from "../../src/firebase/invites";
import { createLobby, joinLobby } from "../../src/firebase/lobby";
import { loadTeams, setTeamRepository } from "../../src/game/managers/TeamManager";
import { friendshipKey } from "../../src/social/friends";
import type { Team } from "../../src/types/Team";
import { configureFirebase } from "./edge";

configureFirebase();

let templateIndex = 0;

function coachTeam(): Team {
  const templates = getComputerTeamTemplates();
  const template = templates[templateIndex++ % templates.length];
  if (!template) throw new Error("no computer templates");
  const team = createComputerTeamFromTemplate(template.id);
  delete team.computerCoached;
  delete team.computerTemplateId;
  team.coachName = "Coach";
  return team;
}

async function openLeague(organizer: string, places = 4): Promise<CompetitionDoc> {
  return as(organizer, () =>
    openOnlineCompetition({
      type: "league",
      name: "Spike Cup",
      organizerUid: organizer,
      team: null,
      online: { places, listed: true, roundDays: 7, computerGames: "simulate" },
    })
  );
}

function extraEntrant(id: string, ownerUid: string): CompetitionEntrant {
  return { id, teamId: id, ownerUid, name: id, rosterName: "Orc", seed: 9 };
}

const stored = async (competition: CompetitionDoc, uid: string) => {
  const found = await as(uid, () => getCompetition(competition.type, competition.id));
  if (!found) throw new Error("competition missing");
  return found;
};

const computerCoachedFor = (uid: string, entrant: CompetitionDoc["entrants"][number]) =>
  entrant.ownerUid === uid ? { ...entrant, computerCoached: true as const } : entrant;

const withOffSeason = (
  latest: CompetitionDoc,
  change: (redrafts: OffSeasonRedrafts) => OffSeasonRedrafts
) =>
  latest.type === "league"
    ? { ...latest, offSeason: change(latest.offSeason ?? { redrafted: [] }) }
    : null;

const entrantIdOf = (entrants: CompetitionDoc["entrants"], uid: string) =>
  entrants.find((entrant) => entrant.ownerUid === uid)?.id ?? "";

const offSeasonOf = (competition: CompetitionDoc) =>
  competition.type === "league" ? competition.offSeason : undefined;

const expectRefusedUpdate = (
  uid: string,
  leagueId: string,
  change: (latest: CompetitionDoc) => CompetitionDoc | null
) =>
  expect(as(uid, () => updateCompetition("league", leagueId, change))).rejects.toMatchObject(
    PERMISSION_DENIED
  );

beforeAll(loadRules);
afterAll(closeEmulatorApps);
beforeEach(() => {
  localStorage.clear();
  setTeamRepository(null);
});

it("take a coach's teams one at a time, and let them take each one back out", async () => {
  const organizer = uniqueUid("organizer");
  const amy = uniqueUid("amy");
  const league = await openLeague(organizer);
  const amyOpen = await as(amy, () => listOpenCompetitions("league"));
  expect(amyOpen.map((found) => found.id)).toContain(league.id);

  await as(amy, () => enterCompetition({ competition: league, team: coachTeam(), uid: amy }));
  await as(amy, () => enterCompetition({ competition: league, team: coachTeam(), uid: amy }));
  const entered = await stored(league, amy);
  expect(entered.participantUids).toEqual([amy]);
  expect(entered.entrants).toEqual([
    expect.objectContaining({ ownerUid: amy }),
    expect.objectContaining({ ownerUid: amy }),
  ]);

  await expect(
    as(amy, () =>
      updateCompetition("league", league.id, (latest) => ({
        ...latest,
        entrants: [...latest.entrants, extraEntrant("third", amy)],
      }))
    )
  ).rejects.toMatchObject(PERMISSION_DENIED);

  const [first, second] = entered.entrants.map((entrant) => entrant.id);
  await as(amy, () => leaveCompetition({ competition: entered, uid: amy, entrantId: String(first) }));
  const oneLeft = await stored(league, amy);
  expect(oneLeft.participantUids).toEqual([amy]);
  expect(oneLeft.entrants.map((entrant) => entrant.id)).toEqual([second]);

  await as(amy, () => leaveCompetition({ competition: oneLeft, uid: amy, entrantId: String(second) }));
  const amyAfterLeave = await stored(league, amy);
  expect(amyAfterLeave.entrants).toEqual([]);
  expect(amyAfterLeave.participantUids).toEqual([]);
});

it("refuse a team entered in another coach's name, past the last place, or after the start", async () => {
  const organizer = uniqueUid("organizer");
  const [amy, bob, mallory] = [uniqueUid("amy"), uniqueUid("bob"), uniqueUid("mallory")];
  const league = await openLeague(organizer, 2);
  await as(amy, () => enterCompetition({ competition: league, team: coachTeam(), uid: amy }));

  await expect(
    as(mallory, () =>
      updateCompetition("league", league.id, (latest) => ({
        ...latest,
        entrants: [...latest.entrants, extraEntrant("forged", amy)],
        participantUids: [...latest.participantUids, mallory],
      }))
    )
  ).rejects.toMatchObject(PERMISSION_DENIED);
  await expectRefusedUpdate(mallory, league.id, (latest) => ({
    ...latest,
    entrants: [...latest.entrants, { ...extraEntrant(`coach:${mallory}:quiet`, mallory), teamId: "quiet" }],
  }));
  await as(bob, () => enterCompetition({ competition: league, team: coachTeam(), uid: bob }));
  const mallorySees = await as(mallory, () => listOpenCompetitions("league"));
  expect(mallorySees.map((found) => found.id)).not.toContain(league.id);
  await expectRefusedUpdate(mallory, league.id, (latest) => ({
    ...latest,
    entrants: [...latest.entrants, extraEntrant("late", mallory)],
    participantUids: [...latest.participantUids, mallory],
  }));
  await expect(
    as(amy, () =>
      updateCompetition("league", league.id, (latest) => ({ ...latest, status: "active" }))
    )
  ).rejects.toMatchObject(PERMISSION_DENIED);
});

it("release only the team that left, even when the page was out of date", async () => {
  const organizer = uniqueUid("organizer");
  const amy = uniqueUid("amy");
  const league = await openLeague(organizer);
  const [first, second] = [coachTeam(), coachTeam()];
  await as(amy, () => enterCompetition({ competition: league, team: first, uid: amy }));
  await as(amy, () => enterCompetition({ competition: league, team: second, uid: amy }));
  const stale = await stored(league, amy);
  const leaving = entrantIdOf(stale.entrants.filter((entrant) => entrant.teamId === second.id), amy);

  await as(amy, () => leaveCompetition({ competition: stale, uid: amy, entrantId: leaving }));
  await as(amy, () => leaveCompetition({ competition: stale, uid: amy, entrantId: leaving }));
  const locks = new Map(loadTeams().map((team) => [team.id, team.activeCompetitionId]));
  expect([locks.get(first.id), locks.get(second.id)]).toEqual([league.id, undefined]);
  const kept = await stored(league, amy);
  expect(kept.entrants.map((entrant) => entrant.teamId)).toEqual([first.id]);
});

it("refuse a sign-up or withdrawal that copies another coach's entrant", async () => {
  const organizer = uniqueUid("organizer");
  const [amy, bob, mallory] = [uniqueUid("amy"), uniqueUid("bob"), uniqueUid("mallory")];
  const league = await openLeague(organizer);
  await as(amy, () => enterCompetition({ competition: league, team: coachTeam(), uid: amy }));
  await as(bob, () => enterCompetition({ competition: league, team: coachTeam(), uid: bob }));

  await expectRefusedUpdate(mallory, league.id, (latest) => ({
    ...latest,
    entrants: [...latest.entrants, ...latest.entrants.slice(0, 1), extraEntrant("mine", mallory)],
    participantUids: [...latest.participantUids, mallory],
  }));
  await expect(
    as(amy, () =>
      updateCompetition("league", league.id, (latest) => {
        const others = latest.entrants.filter((entrant) => entrant.ownerUid !== amy);
        return {
          ...latest,
          entrants: [...others, ...others],
          participantUids: latest.participantUids.filter((uid) => uid !== amy),
        };
      })
    )
  ).rejects.toMatchObject(PERMISSION_DENIED);
  const amyEntered = await stored(league, amy);
  expect(amyEntered.entrants).toHaveLength(2);

  const amyEntrant = amyEntered.entrants.find((entrant) => entrant.ownerUid === amy);
  await expect(
    as(mallory, () =>
      updateCompetition("league", league.id, (latest) => ({
        ...latest,
        entrants: [...latest.entrants, { ...extraEntrant(String(amyEntrant?.id), mallory), teamId: String(amyEntrant?.teamId) }],
        participantUids: [...latest.participantUids, mallory],
      }))
    )
  ).rejects.toMatchObject(PERMISSION_DENIED);
  await expect(
    as(mallory, () =>
      updateCompetition("league", league.id, (latest) => ({
        ...latest,
        entrants: [...latest.entrants, extraEntrant("own:mine", mallory)],
        participantUids: [...latest.participantUids, mallory],
      }))
    )
  ).rejects.toMatchObject(PERMISSION_DENIED);
});

it("keep a signed-up team coached by its coach", async () => {
  const organizer = uniqueUid("organizer");
  const amy = uniqueUid("amy");
  const league = await openLeague(organizer);
  await as(amy, () => enterCompetition({ competition: league, team: coachTeam(), uid: amy }));
  await expect(
    as(amy, () =>
      updateCompetition("league", league.id, (latest) => ({
        ...latest,
        entrants: latest.entrants.map((entrant) => computerCoachedFor(amy, entrant)),
      }))
    )
  ).rejects.toMatchObject(PERMISSION_DENIED);
});

it("start when the organizer says, with computer teams in the empty places", async () => {
  const organizer = uniqueUid("organizer");
  const amy = uniqueUid("amy");
  const league = await openLeague(organizer, 4);
  await as(amy, () => enterCompetition({ competition: league, team: coachTeam(), uid: amy }));

  const started = await as(organizer, async () =>
    startOnlineCompetition({ competition: await stored(league, organizer), random: () => 0.3 })
  );

  expect(started.status).toBe("active");
  expect(started.entrants.filter((entrant) => entrant.computerCoached)).toHaveLength(3);
  expect(started.fixtures).toHaveLength(6);
  const amyStarted = await stored(league, amy);
  expect(amyStarted.online?.startedAt).toBeTypeOf("number");
  const late = uniqueUid("late");
  await expect(
    as(late, () => enterCompetition({ competition: started, team: coachTeam(), uid: late }))
  ).rejects.toThrow("Sign-ups for this competition are closed.");
  await expect(
    as(late, () =>
      updateCompetition("league", league.id, (latest) => ({
        ...latest,
        entrants: [...latest.entrants, extraEntrant("late", late)],
        participantUids: [...latest.participantUids, late],
      }))
    )
  ).rejects.toMatchObject(PERMISSION_DENIED);
});

it("send fixture invites only between its coaches, and competition invites only to friends", async () => {
  const organizer = uniqueUid("organizer");
  const [amy, bob, carol] = [uniqueUid("amy"), uniqueUid("bob"), uniqueUid("carol")];
  const league = await openLeague(organizer, 2);
  await as(amy, () => enterCompetition({ competition: league, team: coachTeam(), uid: amy }));
  await as(bob, () => enterCompetition({ competition: league, team: coachTeam(), uid: bob }));
  const context = { competitionType: "league" as const, competitionId: league.id, fixtureId: "round-1-match-1" };

  await as(amy, () => sendFixtureInvite({ fromUid: amy, toUid: bob, code: "ABC234", context, competitionName: league.name }));
  await expect(
    as(amy, () => sendFixtureInvite({ fromUid: amy, toUid: carol, code: "ABC234", context, competitionName: league.name }))
  ).rejects.toMatchObject(PERMISSION_DENIED);

  await expect(as(amy, () => sendCompetitionInvite({ fromUid: amy, toUid: carol, competition: league }))).rejects.toMatchObject(PERMISSION_DENIED);
  await as(amy, () => requestFriend({ me: amy, other: carol }));
  await as(carol, () => acceptFriend(friendshipKey(amy, carol)));
  await as(amy, () => sendCompetitionInvite({ fromUid: amy, toUid: carol, competition: league }));
});

it("hold a fixture lobby for the other coach, who gets the other team", async () => {
  const [amy, bob, mallory] = [uniqueUid("amy"), uniqueUid("bob"), uniqueUid("mallory")];
  const [home, away] = [coachTeam(), coachTeam()];
  const lobby = await as(amy, () =>
    createLobby(amy, "Amy", {
      context: { competitionType: "league", competitionId: "l", fixtureId: "f" },
      homeTeam: home,
      awayTeam: away,
      hostSide: "away",
      reservedFor: bob,
    })
  );
  expect(lobby.players[amy]?.team?.id).toBe(away.id);

  await expect(as(mallory, () => joinLobby(lobby.code, mallory, "Mallory"))).rejects.toThrow(
    "only the other coach in it can join"
  );
  const joined = await as(bob, () => joinLobby(lobby.code, bob, "Bob"));
  expect(joined.players[bob]?.team?.id).toBe(home.id);
});

it("let each coach mark only their own team redrafted in the off-season", async () => {
  const organizer = uniqueUid("organizer");
  const [amy, bob] = [uniqueUid("amy"), uniqueUid("bob")];
  const league = await openLeague(organizer, 2);
  await as(amy, () => enterCompetition({ competition: league, team: coachTeam(), uid: amy }));
  await as(bob, () => enterCompetition({ competition: league, team: coachTeam(), uid: bob }));
  await as(organizer, async () =>
    startOnlineCompetition({ competition: await stored(league, organizer), random: () => 0.3 })
  );
  const offSeason = (uid: string, change: (redrafts: OffSeasonRedrafts) => OffSeasonRedrafts) =>
    as(uid, () => updateCompetition("league", league.id, (latest) => withOffSeason(latest, change)));
  await offSeason(organizer, () => ({ redrafted: [], deadline: 1 }));
  const { entrants } = await stored(league, amy);
  const idOf = (uid: string) => entrantIdOf(entrants, uid);

  await expect(offSeason(amy, (redrafts) => ({ ...redrafts, redrafted: [idOf(bob)] }))).rejects.toMatchObject(PERMISSION_DENIED);
  await expect(offSeason(amy, (redrafts) => ({ ...redrafts, deadline: 2 }))).rejects.toMatchObject(PERMISSION_DENIED);
  await offSeason(amy, (redrafts) => ({ ...redrafts, redrafted: [idOf(amy)] }));
  await expect(offSeason(bob, () => ({ redrafted: [idOf(bob)], deadline: 1 }))).rejects.toMatchObject(PERMISSION_DENIED);
  await offSeason(bob, (redrafts) => ({ ...redrafts, redrafted: [...redrafts.redrafted, idOf(bob)] }));

  const after = await stored(league, organizer);
  expect(offSeasonOf(after)).toEqual({
    redrafted: [idOf(amy), idOf(bob)],
    deadline: 1,
  });
});

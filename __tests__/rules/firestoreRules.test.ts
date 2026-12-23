import { fixtureValue } from "../../src/testing/fixtureValue";
import { deleteApp, type FirebaseApp, initializeApp } from "firebase/app";
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  type Firestore,
  getDoc,
  getDocs,
  setDoc,
  terminate,
  updateDoc,
} from "firebase/firestore";
import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";

const PROJECT = "demo-bloodbowl-rules";

const { firestoreMock, authMock } = await vi.hoisted(() => import("../utils/firebaseRulesMocks"));
vi.mock("firebase/firestore", firestoreMock);
vi.mock("firebase/auth", authMock);

import {
  HOUSE_BOT_EMAIL,
  HOUSE_BOT_UID,
} from "../../src/firebase/houseBotAccount";
import {
  cancelEndMatch,
  commitSeed,
  closeHostedLobby,
  createLobby,
  finishMatch,
  heartbeat,
  joinLobby,
  type LobbyDoc,
  pauseClock,
  requestEndMatch,
  resumeClock,
  revealSeed,
  selectTeam,
  setCoinFlipChoice,
  setCoinFlipReady,
  setCoinFlipWinner,
  setReady,
  setTurnDeadline,
  startMatch,
  updateSettings,
  DEFAULT_SETTINGS,
} from "../../src/firebase/lobby";
import { markPresent } from "../../src/firebase/matchPresence";
import { fetchMatch, persistMatch } from "../../src/firebase/matchSaves";
import {
  closeWalkovers,
  recordCompetitionFixture,
  withdrawFromCompetition,
} from "../../src/competition/resultRecording";
import { getCompetition, updateCompetition } from "../../src/competition/repository";
import {
  computeStandings,
  generateRoundRobin,
  generatePlayOffs,
  generateSingleElimination,
  placeSemiFinalLosers,
  seedEntrants,
} from "../../src/competition/logic";
import {
  type CompetitionEntrant,
  DEFAULT_LEAGUE_POINTS,
  type LeagueDoc,
  type TournamentDoc,
} from "../../src/competition/types";
import { getTeamById, saveTeam } from "../../src/game/managers/TeamManager";
import { type Team } from "../../src/types/Team";
import { type SevensRuleset } from "../../src/game/rules/sevensRuleset";
import { configureFirebase, signIn } from "./edge";
import { connectEmulator, loadRules } from "./emulator";

configureFirebase();

const HOST = "host-uid";
const GUEST = "guest-uid";
const STRANGER = "stranger-uid";
const ORGANIZER = "organizer-uid";
const THIRD = "third-uid";
const ADMIN = "owner";

const BOT = HOUSE_BOT_UID;

const SQUATTER = "squatter-uid";

type EditableFixture = { id: string; status: string; result: unknown } & Record<
  string,
  unknown
>;

const apps: FirebaseApp[] = [];
const dbs = new Map<string, Firestore>();

function dbFor(uid: string): Firestore {
  const known = dbs.get(uid);
  if (known) return known;
  const app = initializeApp({ projectId: PROJECT }, uid);
  apps.push(app);
  const db = connectEmulator(app, {
    mockUserToken:
      uid === ADMIN
        ? ADMIN
        : {
            sub: uid,
            user_id: uid,
            ...((uid === BOT || uid === SQUATTER) && { email: HOUSE_BOT_EMAIL }),
          },
  });
  dbs.set(uid, db);
  return db;
}

function as<T>(uid: string, work: () => Promise<T>): Promise<T> {
  signIn(uid, dbFor(uid), uid === BOT || uid === SQUATTER ? HOUSE_BOT_EMAIL : null);
  return work();
}

const game = (uid: string, code: string) => doc(dbFor(uid), "games", code);
const presence = (uid: string, code: string, whose: string) => doc(dbFor(uid), "games", code, "presence", whose);

const resumeGuestClock = (code: string) =>
  as(GUEST, () =>
    resumeClock({ code, uid: GUEST, remainingBankMs: 1000, newDeadline: Date.now() })
  );

const PERMISSION_DENIED = { code: "permission-denied" };

const stored = async (code: string) => {
  const snapshot = await getDoc(game(ADMIN, code));
  return snapshot.data() as LobbyDoc;
};

const team = (id: string) => ({ id, name: id, players: [] }) as unknown as Team;

interface Seats {
  homeEntrantId?: string | null;
  awayEntrantId?: string | null;
}

const entrantOf = (uid: string) => `e-${uid}`;
const seatsOf = (fixture: Seats) => [fixture.homeEntrantId, fixture.awayEntrantId];
const plays = (uid: string) => (fixture: Seats) => seatsOf(fixture).includes(entrantOf(uid));
const guestInRoundOne = (fixture: Seats & { round: number }) =>
  fixture.round === 1 && plays(GUEST)(fixture);
const readyForGuest = (fixture: Seats & { status: string }) =>
  fixture.status === "ready" && plays(GUEST)(fixture);
const readyToAdvance = (fixture: { status: string; nextFixtureId?: string | null }) =>
  fixture.status === "ready" && Boolean(fixture.nextFixtureId);
const otherRuleset = (ruleset: string | undefined) =>
  ruleset === "naf-sevens-2026-09-26" ? "gw-2025" : "naf-sevens-2026-09-26";
const withdrawing = (uid: string) => <E extends { id: string }>(entrant: E) =>
  entrant.id === entrantOf(uid) ? { ...entrant, withdrawn: true } : entrant;
const opponentOf = (uid: string, fixture: Seats) =>
  fixture.homeEntrantId === entrantOf(uid) ? fixture.awayEntrantId : fixture.homeEntrantId;
const scoreWonBy = (uid: string, fixture: Seats) =>
  fixture.homeEntrantId === entrantOf(uid)
    ? { homeScore: 2, awayScore: 0 }
    : { homeScore: 0, awayScore: 2 };
const scoreLostBy = (uid: string, fixture: Seats) =>
  fixture.homeEntrantId === entrantOf(uid)
    ? { homeScore: 0, awayScore: 2 }
    : { homeScore: 2, awayScore: 0 };
const record = (counted: { wins?: number; losses?: number }) => [counted.wins ?? 0, counted.losses ?? 0];
const homeWinRecord = (isHome: boolean) => (isHome ? [1, 0] : [0, 1]);
const gamesPlayed = (counted: { wins?: number; losses?: number }) =>
  (counted.wins ?? 0) + (counted.losses ?? 0);
const otherSlot = (slot: unknown) => (slot === "home" ? "away" : "home");
const outsiderOf = (fixture: Seats) => (uid: string) => uid !== ORGANIZER && !plays(uid)(fixture);

async function openLobby(): Promise<string> {
  const lobby = await as(HOST, () => createLobby(HOST, "Host"));
  return lobby.code;
}

async function joinedLobby(): Promise<string> {
  const code = await openLobby();
  await as(GUEST, () => joinLobby(code, GUEST, "Guest"));
  return code;
}

async function seededLobby(): Promise<string> {
  const code = await joinedLobby();
  await as(HOST, () => commitSeed(code, HOST));
  await as(GUEST, () => commitSeed(code, GUEST));
  await as(HOST, () => revealSeed(code, HOST));
  await as(GUEST, () => revealSeed(code, GUEST));
  return code;
}

async function markQuiet(code: string, ms: number): Promise<void> {
  await updateDoc(game(ADMIN, code), {
    [`players.${HOST}.lastSeen`]: Date.now() - ms,
  });
}

function saveMatch(uid: string, code: string): Promise<void> {
  return as(uid, () => persistMatch(code, {} as never, { rng: {}, matchStats: {}, applied: 3 } as never));
}

async function selectTeamDirectly(code: string): Promise<void> {
  await updateDoc(game(ADMIN, code), {
    [`players.${HOST}.team`]: { id: "host-team" },
    [`players.${GUEST}.team`]: { id: "guest-team" },
  });
}

async function activeMatch(): Promise<string> {
  const code = await seededLobby();
  await as(HOST, () =>
    startMatch({
      code,
      settings: DEFAULT_SETTINGS,
      hostUid: HOST,
      guestUid: GUEST,
    })
  );
  return code;
}

const entrants = (): CompetitionEntrant[] =>
  seedEntrants(
    [GUEST, HOST, THIRD, ORGANIZER].map((uid) => ({
      id: `e-${uid}`,
      teamId: `team-${uid}`,
      ownerUid: uid,
      coachUid: uid,
      name: uid,
      rosterName: "Human",
    }))
  );
const context = (comp: LeagueDoc | TournamentDoc, fixtureId: string) => ({
  competitionType: comp.type,
  competitionId: comp.id,
  fixtureId,
});

const leagueRef = (uid: string, id: string) =>
  doc(dbFor(uid), "leagues", id);

const storedLeague = async (id: string) => {
  const snapshot = await getDoc(leagueRef(ADMIN, id));
  return snapshot.data() as LeagueDoc;
};

const storedTournament = async (id: string) => {
  const snapshot = await getDoc(doc(dbFor(ADMIN), "tournaments", id));
  return snapshot.data() as TournamentDoc;
};

function expectLocalLeagueFixtureReady(compId: string, fixtureId: string) {
  const copy = JSON.parse(fixtureValue(localStorage.getItem("bloodbowl_competitions")));
  expect(
    copy[`league:${compId}`].fixtures.find((f: { id: string }) => f.id === fixtureId).status
  ).toBe("ready");
}

const strangerRecordAttempt = (comp: LeagueDoc, fixtureId: string) =>
  as(STRANGER, () =>
    recordCompetitionFixture({
      context: context(comp, fixtureId),
      homeScore: 2,
      awayScore: 1,
    })
  );

const guestsFixture = (comp: LeagueDoc) => {
  const fixture = fixtureValue(
    comp.fixtures.find((f) =>
      [f.homeEntrantId, f.awayEntrantId].includes(`e-${GUEST}`)
    )
  );
  const rival = fixtureValue(
    [fixture.homeEntrantId, fixture.awayEntrantId].find(
      (id) => id !== `e-${GUEST}`
    )
  ).replace("e-", "");
  return { fixture, rival };
};

beforeAll(loadRules);

afterAll(async () => {
  await Promise.all([...dbs.values()].map((db) => terminate(db)));
  await Promise.all(apps.map((app) => deleteApp(app)));
});

beforeEach(() => {
  sessionStorage.clear();
  localStorage.clear();
});

describe("the house bot", () => {
  it("closes a lobby it hosts, with a coach still seated", async () => {
    const {code} = await as(BOT, () => createLobby(BOT, "House Bot"));
    await as(GUEST, () => joinLobby(code, GUEST, "Guest"));
    await as(BOT, () => closeHostedLobby(code, BOT));
    const lobbySnapshot = await getDoc(game(ADMIN, code));
    expect(lobbySnapshot.exists()).toBe(false);
  });

  it("keeps its pointer when an invite moved it first", async () => {
    const {code} = await as(BOT, () => createLobby(BOT, "House Bot"));
    await setDoc(doc(dbFor(BOT), "users", BOT), { activeMatchCode: "NEWER1" }, { merge: true });
    await as(BOT, () => closeHostedLobby(code, BOT));
    const botUser = await getDoc(doc(dbFor(ADMIN), "users", BOT));
    expect(botUser.data()?.["activeMatchCode"]).toBe("NEWER1");
  });

  it("keeps the old lobby announcement writable only by the bot's account", async () => {
    const code = await openLobby();
    await setDoc(doc(dbFor(BOT), "houseBots", BOT), { code, updatedAt: Date.now() });
    await expect(setDoc(doc(dbFor(HOST), "houseBots", HOST), { code, updatedAt: Date.now() })).rejects.toMatchObject(PERMISSION_DENIED);
    await expect(setDoc(doc(dbFor(GUEST), "houseBots", BOT), { code, updatedAt: Date.now() })).rejects.toMatchObject(PERMISSION_DENIED);
    await expect(setDoc(doc(dbFor(SQUATTER), "houseBots", SQUATTER), { code, updatedAt: Date.now() })).rejects.toMatchObject(PERMISSION_DENIED);
  });
});

describe("a whole online match, as the app writes it", () => {
  it("is allowed from lobby to agreed end", async () => {
    const code = await openLobby();
    await as(GUEST, () => joinLobby(code, GUEST, "Guest"));
    await as(GUEST, () => joinLobby(code, GUEST, "Guest"));
    await as(HOST, () => selectTeam(code, HOST, team("host-team")));
    await as(GUEST, () => selectTeam(code, GUEST, team("guest-team")));
    await as(HOST, () => updateSettings(code, DEFAULT_SETTINGS));
    await as(HOST, () => commitSeed(code, HOST));
    await as(GUEST, () => commitSeed(code, GUEST));
    await as(HOST, () => revealSeed(code, HOST));
    await as(GUEST, () => revealSeed(code, GUEST));
    await as(HOST, () => setReady(code, HOST, true));
    await as(GUEST, () => setReady(code, GUEST, true));
    await as(HOST, () =>
      startMatch({
        code,
        settings: DEFAULT_SETTINGS,
        hostUid: HOST,
        guestUid: GUEST,
      })
    );

    await as(HOST, () => setCoinFlipReady(code, true));
    await as(GUEST, () => setCoinFlipReady(code, false));
    await as(HOST, () => setCoinFlipWinner(code, "guest-team"));
    await as(GUEST, () => setCoinFlipChoice(code, "guest-team"));
    await as(HOST, () => setTurnDeadline(code, Date.now(), "t:1:1"));
    await as(GUEST, () => setTurnDeadline(code, Date.now(), "t:1:2"));
    await as(HOST, () => heartbeat(code, HOST));
    await as(GUEST, () => heartbeat(code, GUEST));
    await as(GUEST, () => pauseClock(code, GUEST));
    await resumeGuestClock(code);
    await saveMatch(HOST, code);
    await saveMatch(GUEST, code);
    await as(HOST, () => requestEndMatch(code, HOST));
    await as(GUEST, () => cancelEndMatch(code));
    await as(GUEST, () => requestEndMatch(code, GUEST));
    await as(HOST, () => finishMatch(code, "finished"));

    const finishedMatch = await stored(code);
    expect(finishedMatch.status).toBe("finished");
  });

  it("lets a coach abandon once the other has gone, and it stays over", async () => {
    const code = await activeMatch();
    await markQuiet(code, 25_000);
    await as(GUEST, () => finishMatch(code, "abandoned"));
    await expect(updateDoc(game(HOST, code), { status: "active" })).rejects.toMatchObject(PERMISSION_DENIED);
  });
});

describe("a stranger", () => {
  it("can fetch a lobby by code but cannot list games", async () => {
    const code = await openLobby();
    const strangerView = await getDoc(game(STRANGER, code));
    expect(strangerView.exists()).toBe(true);
    await expect(getDocs(collection(dbFor(STRANGER), "games"))).rejects.toMatchObject(PERMISSION_DENIED);
  });

  it("cannot take the host's seat with the guest seat", async () => {
    const code = await openLobby();
    await expect(
      updateDoc(game(STRANGER, code), {
        guestUid: STRANGER,
        hostUid: STRANGER,
      })
    ).rejects.toMatchObject(PERMISSION_DENIED);
    const seatedMatch = await stored(code);
    expect(seatedMatch.hostUid).toBe(HOST);
  });

  it("cannot change anything else while taking the seat", async () => {
    const code = await openLobby();
    const {players} = await stored(code);
    const mine = {
      uid: STRANGER,
      displayName: "S",
      team: null,
      ready: false,
    };
    await expect(
      updateDoc(game(STRANGER, code), {
        guestUid: STRANGER,
        status: "active",
        players: { ...players, [STRANGER]: mine },
      })
    ).rejects.toMatchObject(PERMISSION_DENIED);
    await expect(
      updateDoc(game(STRANGER, code), {
        guestUid: STRANGER,
        players: { [STRANGER]: mine },
      })
    ).rejects.toMatchObject(PERMISSION_DENIED);
  });

  it("cannot be the host taking their own guest seat", async () => {
    const code = await openLobby();
    await expect(updateDoc(game(HOST, code), { guestUid: HOST })).rejects.toMatchObject(PERMISSION_DENIED);
  });

  it("cannot take a seat in someone else's name", async () => {
    const code = await openLobby();
    await expect(updateDoc(game(STRANGER, code), { guestUid: GUEST })).rejects.toMatchObject(PERMISSION_DENIED);
  });

  it("cannot join a full lobby, write to a match, or delete anything", async () => {
    const code = await joinedLobby();
    await expect(updateDoc(game(STRANGER, code), { guestUid: STRANGER })).rejects.toMatchObject(PERMISSION_DENIED);
    await expect(updateDoc(game(STRANGER, code), { status: "abandoned" })).rejects.toMatchObject(PERMISSION_DENIED);
    await expect(deleteDoc(game(STRANGER, code))).rejects.toMatchObject(PERMISSION_DENIED);
  });

  it("cannot create a lobby that is already joined or seeded", async () => {
    const base = {
      code: "EVILEE",
      hostUid: STRANGER,
      status: "lobby",
      settings: DEFAULT_SETTINGS,
      players: { [STRANGER]: { uid: STRANGER } },
    };
    const ref = game(STRANGER, "EVILEE");
    await expect(setDoc(ref, { ...base, guestUid: GUEST })).rejects.toMatchObject(PERMISSION_DENIED);
    await expect(setDoc(ref, { ...base, guestUid: null, status: "active" })).rejects.toMatchObject(PERMISSION_DENIED);
    await expect(
      setDoc(ref, { ...base, guestUid: null, seedCommits: { [GUEST]: "x" } })
    ).rejects.toMatchObject(PERMISSION_DENIED);
  });
});

describe("the other coach in a game", () => {
  it("cannot take the host's seat, then delete the match", async () => {
    const code = await activeMatch();
    await expect(updateDoc(game(GUEST, code), { hostUid: GUEST })).rejects.toMatchObject(PERMISSION_DENIED);
    await expect(updateDoc(game(HOST, code), { guestUid: HOST })).rejects.toMatchObject(PERMISSION_DENIED);
    await expect(deleteDoc(game(GUEST, code))).rejects.toMatchObject(PERMISSION_DENIED);
    await expect(deleteDoc(game(HOST, code))).rejects.toMatchObject(PERMISSION_DENIED);
    const storedMatch = await stored(code);
    expect(storedMatch.status).toBe("active");
  });

  it("cannot edit the other coach's player entry", async () => {
    const code = await joinedLobby();
    await expect(as(GUEST, () => setReady(code, HOST, true))).rejects.toMatchObject(PERMISSION_DENIED);
    await expect(as(HOST, () => selectTeam(code, GUEST, team("worse")))).rejects.toMatchObject(PERMISSION_DENIED);
  });

  it("cannot change their own team once the match has started", async () => {
    const code = await activeMatch();
    await expect(as(GUEST, () => selectTeam(code, GUEST, team("better")))).rejects.toMatchObject(PERMISSION_DENIED);
    await as(GUEST, () => heartbeat(code, GUEST));
  });

  it("cannot end a live match alone while the other coach is still there", async () => {
    const code = await activeMatch();
    await expect(as(GUEST, () => finishMatch(code, "abandoned"))).rejects.toMatchObject(PERMISSION_DENIED);
    await as(HOST, () => heartbeat(code, HOST));
    await expect(as(GUEST, () => finishMatch(code, "abandoned"))).rejects.toMatchObject(PERMISSION_DENIED);
    await markQuiet(code, 10_000);
    await expect(as(GUEST, () => finishMatch(code, "abandoned"))).rejects.toMatchObject(PERMISSION_DENIED);
  });

  it("cannot end a live match while the other coach's match presence is fresh", async () => {
    const code = await activeMatch();
    await markQuiet(code, 25_000);
    await as(HOST, () => markPresent(code, HOST));
    await expect(as(GUEST, () => finishMatch(code, "abandoned"))).rejects.toMatchObject(PERMISSION_DENIED);
    await setDoc(presence(ADMIN, code, HOST), { lastSeen: Date.now() - 25_000 });
    await as(GUEST, () => finishMatch(code, "abandoned"));
  });

  it("stamps only their own match presence, and never from the future", async () => {
    const code = await activeMatch();
    const stamp = (whose: string, lastSeen: number) => setDoc(presence(GUEST, code, whose), { lastSeen });
    await stamp(GUEST, Date.now());
    await expect(stamp(HOST, Date.now())).rejects.toMatchObject(PERMISSION_DENIED);
    await expect(stamp(GUEST, Date.now() + 3_600_000)).rejects.toMatchObject(PERMISSION_DENIED);
  });

  it("writes only to their own outbox, and nobody outside the match reads it", async () => {
    const code = await activeMatch();
    const outbox = (uid: string, whose: string) => collection(dbFor(uid), "games", code, "outbox", whose, "messages");
    const send = (uid: string, whose: string, from: string) => addDoc(outbox(uid, whose), { from, seq: 1 });
    const sent = await send(HOST, HOST, HOST);
    const received = await getDocs(outbox(GUEST, HOST));
    expect(received.docs.map((message) => message.id)).toEqual([sent.id]);
    await expect(getDocs(outbox(STRANGER, HOST))).rejects.toMatchObject(PERMISSION_DENIED);
    await expect(send(GUEST, HOST, GUEST)).rejects.toMatchObject(PERMISSION_DENIED);
    await expect(send(GUEST, GUEST, HOST)).rejects.toMatchObject(PERMISSION_DENIED);
    await expect(send(STRANGER, STRANGER, STRANGER)).rejects.toMatchObject(PERMISSION_DENIED);
    await expect(updateDoc(doc(outbox(HOST, HOST), sent.id), { seq: 2 })).rejects.toMatchObject(PERMISSION_DENIED);
  });

  it("shares one save with the other coach and nobody else", async () => {
    const code = await activeMatch();
    await expect(saveMatch(STRANGER, code)).rejects.toMatchObject(PERMISSION_DENIED);
    await saveMatch(HOST, code);
    await saveMatch(GUEST, code);
    await expect(as(STRANGER, () => fetchMatch(code))).rejects.toMatchObject(PERMISSION_DENIED);
  });

  it("cannot declare a finish the other coach did not ask for", async () => {
    const code = await activeMatch();
    await expect(as(GUEST, () => finishMatch(code, "finished"))).rejects.toMatchObject(PERMISSION_DENIED);
    await as(GUEST, () => requestEndMatch(code, GUEST));
    await expect(as(GUEST, () => finishMatch(code, "finished"))).rejects.toMatchObject(PERMISSION_DENIED);
    await as(HOST, () => finishMatch(code, "finished"));
  });

  it("cannot stay present with a stamp from the future", async () => {
    const code = await activeMatch();
    await expect(
      updateDoc(game(GUEST, code), {
        [`players.${GUEST}.lastSeen`]: Date.now() + 3_600_000,
      })
    ).rejects.toMatchObject(PERMISSION_DENIED);
  });

  it("cannot close a lobby, nor can the host start one before the seed", async () => {
    const code = await joinedLobby();
    await expect(as(GUEST, () => finishMatch(code, "abandoned"))).rejects.toMatchObject(PERMISSION_DENIED);
    await expect(
      as(HOST, () =>
        startMatch({
          code,
          settings: DEFAULT_SETTINGS,
          hostUid: HOST,
          guestUid: GUEST,
        })
      )
    ).rejects.toMatchObject(PERMISSION_DENIED);
  });

  it("cannot write the other coach's part of the toss, or write it twice", async () => {
    const code = await activeMatch();
    await as(HOST, () => selectTeamDirectly(code));
    await expect(as(GUEST, () => setCoinFlipReady(code, true))).rejects.toMatchObject(PERMISSION_DENIED);
    await expect(as(GUEST, () => setCoinFlipWinner(code, "guest-team"))).rejects.toMatchObject(PERMISSION_DENIED);
    await as(HOST, () => setCoinFlipReady(code, true));
    await expect(as(HOST, () => setCoinFlipWinner(code, "host-team"))).rejects.toMatchObject(PERMISSION_DENIED);
    await as(GUEST, () => setCoinFlipReady(code, false));
    await expect(as(GUEST, () => setCoinFlipWinner(code, "guest-team"))).rejects.toMatchObject(PERMISSION_DENIED);
    await as(HOST, () => setCoinFlipWinner(code, "guest-team"));
    await expect(as(HOST, () => setCoinFlipWinner(code, "host-team"))).rejects.toMatchObject(PERMISSION_DENIED);
    await expect(as(HOST, () => setCoinFlipChoice(code, "host-team"))).rejects.toMatchObject(PERMISSION_DENIED);
    await as(GUEST, () => setCoinFlipChoice(code, "guest-team"));
    await expect(as(GUEST, () => setCoinFlipChoice(code, "host-team"))).rejects.toMatchObject(PERMISSION_DENIED);
  });

  it("cannot spend the other coach's clock or pause in their name", async () => {
    const code = await activeMatch();
    await expect(as(GUEST, () => pauseClock(code, HOST))).rejects.toMatchObject(PERMISSION_DENIED);
    await expect(
      as(GUEST, () =>
        resumeClock({
          code: code,
          uid: HOST,
          remainingBankMs: 0,
          newDeadline: Date.now(),
        })
      )
    ).rejects.toMatchObject(PERMISSION_DENIED);
    await as(GUEST, () => pauseClock(code, GUEST));
    await resumeGuestClock(code);
  });

  it("cannot start the match or change settings unless they host", async () => {
    const code = await seededLobby();
    await expect(
      as(GUEST, () =>
        startMatch({
          code,
          settings: DEFAULT_SETTINGS,
          hostUid: HOST,
          guestUid: GUEST,
        })
      )
    ).rejects.toMatchObject(PERMISSION_DENIED);
    await expect(
      as(GUEST, () =>
        updateSettings(code, { ...DEFAULT_SETTINGS, turnSeconds: 1 })
      )
    ).rejects.toMatchObject(PERMISSION_DENIED);
  });

  it("cannot speak for the other coach in an end request", async () => {
    const code = await activeMatch();
    await expect(as(GUEST, () => requestEndMatch(code, HOST))).rejects.toMatchObject(PERMISSION_DENIED);
  });
});

describe("the shared seed", () => {
  it("takes each coach's own commit and reveal only", async () => {
    const code = await joinedLobby();
    await expect(as(GUEST, () => commitSeed(code, HOST))).rejects.toMatchObject(PERMISSION_DENIED);
    await as(HOST, () => commitSeed(code, HOST));
    await as(GUEST, () => commitSeed(code, GUEST));
    await expect(as(GUEST, () => revealSeed(code, HOST))).rejects.toMatchObject(PERMISSION_DENIED);
  });

  it("refuses a reveal until both coaches have committed", async () => {
    const code = await joinedLobby();
    await as(HOST, () => commitSeed(code, HOST));
    await expect(as(HOST, () => revealSeed(code, HOST))).rejects.toMatchObject(PERMISSION_DENIED);
  });

  it("refuses a second commit or reveal, so nobody can pick the seed late", async () => {
    const code = await joinedLobby();
    await as(HOST, () => commitSeed(code, HOST));
    await as(GUEST, () => commitSeed(code, GUEST));
    await as(HOST, () => revealSeed(code, HOST));
    await expect(
      updateDoc(game(GUEST, code), { [`seedCommits.${GUEST}`]: "chosen" })
    ).rejects.toMatchObject(PERMISSION_DENIED);
    await expect(
      updateDoc(game(HOST, code), { [`seedReveals.${HOST}`]: "chosen" })
    ).rejects.toMatchObject(PERMISSION_DENIED);
  });
});

describe("a competition participant", () => {
  it.each(["leagues", "tournaments"])(
    "keeps the selected Sevens rules fixed in %s, including for the organizer",
    async (collectionName) => {
      const ref = doc(
        dbFor(ORGANIZER),
        collectionName,
        `rules-${collectionName}`
      );
      await setDoc(ref, {
        organizerUid: ORGANIZER,
        ruleset: "naf-sevens-2026-09-26",
        name: "NAF season",
      });
      await expect(
        updateDoc(ref, { name: "Renamed season" })
      ).resolves.toBeUndefined();
      await expect(updateDoc(ref, { ruleset: "gw-2025" })).rejects.toMatchObject(PERMISSION_DENIED);
      await expect(
        setDoc(
          doc(dbFor(ORGANIZER), collectionName, `unknown-${collectionName}`),
          { organizerUid: ORGANIZER, ruleset: "naf-latest" }
        )
      ).rejects.toMatchObject(PERMISSION_DENIED);
    }
  );

  it.each(["leagues", "tournaments"])(
    "keeps a game type fixed in %s and refuses an unknown one",
    async (collectionName) => {
      const ref = doc(
        dbFor(ORGANIZER),
        collectionName,
        `street-${collectionName}`
      );
      await setDoc(ref, {
        organizerUid: ORGANIZER,
        gameType: "street-bowl",
        name: "Street season",
      });
      await expect(
        updateDoc(ref, { name: "Renamed street season" })
      ).resolves.toBeUndefined();
      await expect(updateDoc(ref, { gameType: "sevens" })).rejects.toMatchObject(PERMISSION_DENIED);
      await expect(
        setDoc(
          doc(dbFor(ORGANIZER), collectionName, `dungeon-${collectionName}`),
          { organizerUid: ORGANIZER, gameType: "dungeon-bowl" }
        )
      ).rejects.toMatchObject(PERMISSION_DENIED);
    }
  );

  it.each(["leagues", "tournaments"])(
    "lets the organizer edit a %s document saved before game types",
    async (collectionName) => {
      const ref = doc(
        dbFor(ORGANIZER),
        collectionName,
        `legacy-${collectionName}`
      );
      await setDoc(ref, { organizerUid: ORGANIZER, name: "Old season" });
      await expect(
        updateDoc(ref, { name: "Old season, renamed" })
      ).resolves.toBeUndefined();
      await expect(
        updateDoc(ref, { gameType: "sevens" })
      ).resolves.toBeUndefined();
      await expect(
        updateDoc(ref, { gameType: "beach-bowl" })
      ).rejects.toMatchObject(PERMISSION_DENIED);
    }
  );


  let nextId = 0;

  async function league(ruleset?: SevensRuleset): Promise<LeagueDoc> {
    const list = entrants();
    const fixtures = generateRoundRobin(list);
    const doc_: LeagueDoc = {
      id: `league-${String(Date.now())}-${String(nextId++)}`,
      type: "league",
      name: "League",
      ...(ruleset !== undefined && { ruleset }),
      organizerUid: ORGANIZER,
      participantUids: [HOST, GUEST, THIRD, ORGANIZER],
      status: "active",
      entrants: list,
      fixtures,
      standings: computeStandings(list, fixtures, DEFAULT_LEAGUE_POINTS),
      points: DEFAULT_LEAGUE_POINTS,
      createdAt: 1,
      updatedAt: 1,
    };
    await setDoc(
      doc(dbFor(ORGANIZER), "leagues", doc_.id),
      JSON.parse(JSON.stringify(doc_))
    );
    return doc_;
  }

  async function tournament(ruleset?: SevensRuleset, playOffs = false): Promise<TournamentDoc> {
    const list = entrants();
    const fixtures = playOffs ? generatePlayOffs(list) : generateSingleElimination(list);
    const doc_: TournamentDoc = {
      ...(playOffs && { playOffs: true as const }),
      id: `cup-${String(Date.now())}-${String(nextId++)}`,
      type: "tournament",
      name: "Cup",
      ...(ruleset !== undefined && { ruleset }),
      organizerUid: ORGANIZER,
      participantUids: [HOST, GUEST, THIRD, ORGANIZER],
      status: "active",
      format: "single-elimination",
      entrants: list,
      fixtures,
      standings: computeStandings(list, fixtures),
      createdAt: 1,
      updatedAt: 1,
    };
    await setDoc(
      doc(dbFor(ORGANIZER), "tournaments", doc_.id),
      JSON.parse(JSON.stringify(doc_))
    );
    return doc_;
  }



  it.each([undefined, "gw-2025", "naf-sevens-2026-09-26"] as const)(
    "can report a league result and withdraw their own team with ruleset %s",
    async (ruleset) => {
      const comp = await league(ruleset);
      const { fixture } = guestsFixture(comp);
      const updated = await as(GUEST, () =>
        recordCompetitionFixture({
          context: context(comp, fixture.id),
          homeScore: 2,
          awayScore: 1,
        })
      );
      expect(updated.fixtures.find((f) => f.id === fixture.id)?.status).toBe(
        "complete"
      );

      const after = await as(GUEST, () =>
        withdrawFromCompetition(
          { competitionType: "league", competitionId: comp.id },
          `e-${GUEST}`
        )
      );
      expect(
        after.entrants.find((e) => e.id === `e-${GUEST}`)?.withdrawn
      ).toBe(true);
      const leagueSnapshot = await getDoc(leagueRef(ADMIN, comp.id));
      const stored = leagueSnapshot.data();
      expect(fixtureValue(stored)?.["ruleset"]).toBe(ruleset);
      await expect(
        updateDoc(leagueRef(GUEST, comp.id), {
          ruleset: otherRuleset(ruleset),
        })
      ).rejects.toMatchObject(PERMISSION_DENIED);
    }
  );


  it("closes a withdrawn team's games as walkovers", async () => {
    const comp = await league();
    await as(GUEST, () =>
      withdrawFromCompetition(
        { competitionType: "league", competitionId: comp.id },
        `e-${GUEST}`
      )
    );
    const leagueDoc = await storedLeague(comp.id);
    const games = leagueDoc.fixtures.filter((f) =>
      [f.homeEntrantId, f.awayEntrantId].includes(`e-${GUEST}`)
    );
    expect(games).toHaveLength(3);
    for (const game of games) {
      expect(game.status).toBe("complete");
      expect(game.result?.walkover).toEqual({ withdrawnEntrantIndex: 0 });
    }
  });

  it("closes every game of a big league", async () => {
    const list = seedEntrants(
      [GUEST, ...Array.from({ length: 10 }, () => HOST)].map(
        (uid, index) => ({
          id: `e-${String(index)}`,
          teamId: `team-${String(index)}`,
          ownerUid: uid,
          coachUid: uid,
          name: `Team ${String(index)}`,
          rosterName: "Human",
        })
      )
    );
    const fixtures = generateRoundRobin(list);
    const big: LeagueDoc = {
      id: `league-big-${String(Date.now())}`,
      type: "league",
      name: "Big League",
      organizerUid: ORGANIZER,
      participantUids: [HOST, GUEST, ORGANIZER],
      status: "active",
      entrants: list,
      fixtures,
      standings: computeStandings(list, fixtures, DEFAULT_LEAGUE_POINTS),
      points: DEFAULT_LEAGUE_POINTS,
      createdAt: 1,
      updatedAt: 1,
    };
    await setDoc(
      leagueRef(ORGANIZER, big.id),
      JSON.parse(JSON.stringify(big))
    );
    await as(GUEST, () =>
      withdrawFromCompetition(
        { competitionType: "league", competitionId: big.id },
        "e-0"
      )
    );

    const bigLeague = await storedLeague(big.id);
    expect(
      bigLeague.fixtures.filter((f) => f.result?.walkover)
    ).toHaveLength(10);
  });

  it("cannot fake a walkover, or hide a played result as one", async () => {
    const comp = await league();
    const { fixture, rival } = guestsFixture(comp);
    const guestIndex = comp.entrants.findIndex((e) => e.id === `e-${GUEST}`);
    const walkover = (
      fixtures: LeagueDoc["fixtures"],
      result: Record<string, unknown>
    ) => {
      const copy = JSON.parse(JSON.stringify(fixtures));
      const game = copy.find((f: { id: string }) => f.id === fixture.id);
      game.status = "complete";
      game.result = { homeScore: 0, awayScore: 0, completedAt: 1, ...result };
      return copy;
    };
    const rivalWins = {
      winnerEntrantId: `e-${rival}`,
      walkover: { withdrawnEntrantIndex: guestIndex },
    };

    await expect(
      updateDoc(leagueRef(HOST, comp.id), {
        fixtures: walkover(comp.fixtures, rivalWins),
      })
    ).rejects.toMatchObject(PERMISSION_DENIED);

    await expect(
      updateDoc(leagueRef(GUEST, comp.id), {
        fixtures: walkover(comp.fixtures, {
          ...rivalWins,
          ...scoreLostBy(GUEST, fixture),
        }),
      })
    ).rejects.toMatchObject(PERMISSION_DENIED);

    await updateDoc(leagueRef(ADMIN, comp.id), {
      entrants: comp.entrants.map((e) => withdrawing(GUEST)(e)),
    });
    await expect(
      updateDoc(leagueRef(HOST, comp.id), {
        fixtures: walkover(comp.fixtures, {
          ...rivalWins,
          winnerEntrantId: `e-${GUEST}`,
        }),
      })
    ).rejects.toMatchObject(PERMISSION_DENIED);
    await updateDoc(leagueRef(HOST, comp.id), {
      fixtures: walkover(comp.fixtures, rivalWins),
    });
  });

  it("never records an online result only in a stale local copy", async () => {
    const comp = await league();

    localStorage.setItem(
      "bloodbowl_competitions",
      JSON.stringify({ [`league:${comp.id}`]: comp })
    );
    const { fixture } = guestsFixture(comp);

    await expect(strangerRecordAttempt(comp, fixture.id)).rejects.toMatchObject({
      code: "permission-denied",
    });
    expectLocalLeagueFixtureReady(comp.id, fixture.id);
  });

  it("reports a refused online write even with a local competition of the same id", async () => {
    const comp = await league();
    localStorage.setItem(
      "bloodbowl_competitions",
      JSON.stringify({
        [`league:${comp.id}`]: { ...comp, organizerUid: null },
      })
    );
    const { fixture } = guestsFixture(comp);
    await expect(strangerRecordAttempt(comp, fixture.id)).rejects.toMatchObject({
      code: "permission-denied",
    });
  });

  it("refuses a result for an online competition gone from the server", async () => {
    const comp = await league();
    localStorage.setItem(
      "bloodbowl_competitions",
      JSON.stringify({ [`league:${comp.id}`]: comp })
    );
    await deleteDoc(leagueRef(ORGANIZER, comp.id));
    const { fixture } = guestsFixture(comp);
    await expect(
      as(GUEST, () =>
        recordCompetitionFixture({
          context: context(comp, fixture.id),
          homeScore: 2,
          awayScore: 1,
        })
      )
    ).rejects.toThrow("Competition not found.");
    expectLocalLeagueFixtureReady(comp.id, fixture.id);
  });

  it("keeps a result recorded after the organizer loaded the page", async () => {
    const comp = await league();

    await updateDoc(leagueRef(ADMIN, comp.id), {
      entrants: comp.entrants.map((e) => withdrawing(HOST)(e)),
    });
    const stale = await as(ORGANIZER, () =>
      getCompetition("league", comp.id)
    );
    const played = fixtureValue(
      comp.fixtures.filter(plays(GUEST)).find(plays(THIRD))
    );
    await as(GUEST, () =>
      recordCompetitionFixture({
        context: context(comp, played.id),
        homeScore: 2,
        awayScore: 1,
      })
    );

    await as(ORGANIZER, () => closeWalkovers(fixtureValue(stale)));

    const stored = await storedLeague(comp.id);
    expect(
      stored.fixtures.find((f) => f.id === played.id)?.result
    ).toMatchObject({ homeScore: 2, awayScore: 1 });
    expect(stored.fixtures.filter((f) => f.result?.walkover)).toHaveLength(3);
  });

  it("sends a withdrawn team's knockout opponent through", async () => {
    const comp = await tournament();
    const first = fixtureValue(
      comp.fixtures.find((f) => guestInRoundOne(f))
    );
    const rival = opponentOf(GUEST, first);
    await as(GUEST, () =>
      withdrawFromCompetition(
        { competitionType: "tournament", competitionId: comp.id },
        `e-${GUEST}`
      )
    );
    const stored = await storedTournament(comp.id);
    const final = fixtureValue(
      stored.fixtures.find((f) => f.id === first.nextFixtureId)
    );
    expect([final.homeEntrantId, final.awayEntrantId]).toContain(rival);
  });

  it("walks over a knockout game whose opponent arrives after the withdrawal", async () => {
    const comp = await tournament();
    const semi = fixtureValue(
      comp.fixtures.find((f) => guestInRoundOne(f))
    );
    await as(GUEST, () =>
      recordCompetitionFixture({
        context: context(comp, semi.id),
        ...scoreWonBy(GUEST, semi),
      })
    );
    await as(GUEST, () =>
      withdrawFromCompetition(
        { competitionType: "tournament", competitionId: comp.id },
        `e-${GUEST}`
      )
    );
    const other = fixtureValue(
      comp.fixtures.filter((f) => f.round === 1).find((f) => f.id !== semi.id)
    );
    const reporter = fixtureValue(other.homeEntrantId).replace("e-", "");
    await as(reporter, () =>
      recordCompetitionFixture({
        context: context(comp, other.id),
        homeScore: 2,
        awayScore: 1,
      })
    );
    const stored = await storedTournament(comp.id);
    const final = fixtureValue(
      stored.fixtures.find((f) => f.id === semi.nextFixtureId)
    );
    expect(final.status).toBe("complete");
    expect(final.result?.walkover?.withdrawnEntrantIndex).toBeTypeOf("number");
    expect(final.result?.winnerEntrantId).toBe(other.homeEntrantId);
  });

  it("can report a tournament match, which advances the winner", async () => {
    const comp = await tournament();
    const first = fixtureValue(
      comp.fixtures.find((f) => f.status === "ready")
    );
    const updated = await as(GUEST, () =>
      recordCompetitionFixture({
        context: context(comp, first.id),
        homeScore: 2,
        awayScore: 1,
      })
    );
    const next = fixtureValue(
      updated.fixtures.find((f) => f.id === first.nextFixtureId)
    );
    const winner = first.homeEntrantId;
    expect([next.homeEntrantId, next.awayEntrantId]).toContain(winner);
  });

  it("can report a play-off semi-final, and the organizer then fills the third-place game", async () => {
    const comp = await tournament(undefined, true);
    const semi = fixtureValue(
      comp.fixtures.find((f) => readyForGuest(f))
    );
    const reported = await as(GUEST, () =>
      recordCompetitionFixture({
        context: context(comp, semi.id),
        homeScore: 2,
        awayScore: 1,
      })
    );
    const waiting = fixtureValue(reported.fixtures.find((f) => f.thirdPlace));
    expect([waiting.homeEntrantId, waiting.awayEntrantId]).toEqual([null, null]);

    const placed = await as(ORGANIZER, () =>
      updateCompetition("tournament", comp.id, placeSemiFinalLosers)
    );
    const third = fixtureValue(placed.fixtures.find((f) => f.thirdPlace));
    expect([third.homeEntrantId, third.awayEntrantId]).toContain(semi.awayEntrantId);
  });

  it.each([undefined, "gw-2025", "naf-sevens-2026-09-26"] as const)(
    "can report a knockout game won on Penalties with ruleset %s, which advances the winner",
    async (ruleset) => {
      const comp = await tournament(ruleset);
      const mine = fixtureValue(
        comp.fixtures.find((f) => readyForGuest(f))
      );
      const updated = await as(GUEST, () =>
        recordCompetitionFixture({
          context: context(comp, mine.id),
          homeScore: 1,
          awayScore: 1,
          penalties: {
            home: 2,
            away: 3,
          },
        })
      );
      const next = fixtureValue(
        updated.fixtures.find((f) => f.id === mine.nextFixtureId)
      );
      expect([next.homeEntrantId, next.awayEntrantId]).toContain(
        mine.awayEntrantId
      );
      const ref = doc(dbFor(GUEST), "tournaments", comp.id);
      const refSnapshot = await getDoc(ref);
      expect(fixtureValue(refSnapshot.data())?.["ruleset"]).toBe(ruleset);
      await expect(
        updateDoc(ref, {
          ruleset: otherRuleset(ruleset),
        })
      ).rejects.toMatchObject(PERMISSION_DENIED);
    }
  );

  it("cannot name a Penalties winner the shoot-out does not support, or in a league", async () => {
    const cup = await tournament();
    const mine = fixtureValue(
      cup.fixtures.find((f) => readyForGuest(f))
    );
    const reporterEntrantIndex = cup.entrants.findIndex(
      (e) => e.ownerUid === GUEST
    );
    const reportLevel = (
      ref: ReturnType<typeof doc>,
      all: { id: string }[],
      fixtureId: string,
      penalties: unknown,
      winnerEntrantId: string | null
    ) => {
      const fixtures = JSON.parse(JSON.stringify(all));
      const target = fixtures.find((f: { id: string }) => f.id === fixtureId);
      target.status = "complete";
      target.result = {
        homeScore: 1,
        awayScore: 1,
        penalties,
        winnerEntrantId,
        completedAt: 1,
      };
      return updateDoc(ref, { fixtures, reporterEntrantIndex });
    };
    const cupRef = doc(dbFor(GUEST), "tournaments", cup.id);
    for (const [penalties, winner] of [
      [{ home: 3, away: 2 }, mine.awayEntrantId],

      [{ home: 2, away: 2 }, mine.homeEntrantId],
      [{ home: 3, away: 1 }, mine.homeEntrantId],
    ] as const) {
      await expect(
        reportLevel(cupRef, cup.fixtures, mine.id, penalties, winner)
      ).rejects.toMatchObject(PERMISSION_DENIED);
    }

    const comp = await league();
    const { fixture } = guestsFixture(comp);
    await expect(
      reportLevel(
        leagueRef(GUEST, comp.id),
        comp.fixtures,
        fixture.id,
        { home: 3, away: 2 },
        fixture.homeEntrantId
      )
    ).rejects.toMatchObject(PERMISSION_DENIED);

    await reportLevel(
      leagueRef(GUEST, comp.id),
      comp.fixtures,
      fixture.id,
      null,
      null
    );
  });

  it("sees the result stand when the other coach reports first", async () => {
    const comp = await league();
    const { fixture, rival } = guestsFixture(comp);

    const stale = structuredClone(comp);
    await as(rival, () =>
      recordCompetitionFixture({
        context: context(comp, fixture.id),
        homeScore: 2,
        awayScore: 1,
      })
    );
    const staleFixture = fixtureValue(
      stale.fixtures.find((f) => f.id === fixture.id)
    );
    staleFixture.status = "complete";
    staleFixture.result = {
      homeScore: 2,
      awayScore: 1,
      completedAt: 999,
    };
    stale.reporterEntrantIndex = stale.entrants.findIndex(
      (e) => e.ownerUid === GUEST
    );
    await expect(
      setDoc(leagueRef(GUEST, comp.id), JSON.parse(JSON.stringify(stale)))
    ).rejects.toMatchObject(PERMISSION_DENIED);

    const raced = await as(GUEST, () =>
      recordCompetitionFixture({
        context: context(comp, fixture.id),
        homeScore: 2,
        awayScore: 1,
      })
    );
    expect(
      raced.fixtures.find((f) => f.id === fixture.id)?.result?.homeScore
    ).toBe(2);
  });

  it("counts the result for the later coach's team, once", async () => {
    const comp = await league();
    const { fixture, rival } = guestsFixture(comp);
    const guestTeam = fixtureValue(
      comp.entrants.find((e) => e.ownerUid === GUEST)
    );
    const homeIsGuest = fixture.homeEntrantId === guestTeam.id;
    saveTeam(team(guestTeam.teamId));
    await as(rival, () =>
      recordCompetitionFixture({
        context: context(comp, fixture.id),
        homeScore: 2,
        awayScore: 1,
      })
    );
    localStorage.clear();
    saveTeam(team(guestTeam.teamId));

    const report = () =>
      as(GUEST, () =>
        recordCompetitionFixture({
          context: context(comp, fixture.id),
          homeScore: 2,
          awayScore: 1,
        })
      );
    await report();
    await report();

    const counted = fixtureValue(getTeamById(guestTeam.teamId));
    expect(record(counted)).toEqual(homeWinRecord(homeIsGuest));
  });

  it("cannot put an open competition back to draft, or open a draft", async () => {
    const comp = await league();
    await expect(updateDoc(leagueRef(GUEST, comp.id), { status: "draft" })).rejects.toMatchObject(PERMISSION_DENIED);
    await updateDoc(leagueRef(ORGANIZER, comp.id), { status: "draft" });
    await expect(updateDoc(leagueRef(GUEST, comp.id), { status: "active" })).rejects.toMatchObject(PERMISSION_DENIED);
  });

  it("counts a same-named fixture in another competition", async () => {
    const first = await league();
    const second = await league();
    const { fixture } = guestsFixture(first);
    const guestTeam = fixtureValue(
      first.entrants.find((e) => e.ownerUid === GUEST)
    );
    expect(second.fixtures.map((f) => f.id)).toContain(fixture.id);
    saveTeam(team(guestTeam.teamId));
    for (const comp of [first, second]) {
      await as(GUEST, () =>
        recordCompetitionFixture({
          context: context(comp, fixture.id),
          homeScore: 2,
          awayScore: 1,
        })
      );
    }
    const counted = fixtureValue(getTeamById(guestTeam.teamId));
    expect(gamesPlayed(counted)).toBe(2);
  });

  it("cannot complete a fixture without a real result, or relink a bracket", async () => {
    const comp = await league();

    const { fixture } = guestsFixture(comp);
    const reporterEntrantIndex = comp.entrants.findIndex(
      (e) => e.ownerUid === GUEST
    );
    for (const forged of [
      {},
      { result: { homeScore: -1, awayScore: "two", completedAt: 1 } },
    ]) {
      const fixtures = JSON.parse(JSON.stringify(comp.fixtures));
      const target = fixtures.find(
        (f: { id: string }) => f.id === fixture.id
      );
      Object.assign(target, { status: "complete" }, forged);
      await expect(
        updateDoc(leagueRef(GUEST, comp.id), {
          fixtures,
          reporterEntrantIndex,
        })
      ).rejects.toMatchObject(PERMISSION_DENIED);
    }

    const cup = await tournament();
    const fixtures = JSON.parse(JSON.stringify(cup.fixtures));
    const linked = fixtures.findIndex(
      (f: { nextFixtureId?: string }) => f.nextFixtureId
    );
    fixtures[linked].nextFixtureId = "somewhere-else";
    await expect(
      updateDoc(doc(dbFor(GUEST), "tournaments", cup.id), { fixtures })
    ).rejects.toMatchObject(PERMISSION_DENIED);
  });

  it("cannot report a fixture they are not in, even naming a team of theirs", async () => {
    const comp = await league();
    const { fixture } = guestsFixture(comp);
    const outsider = fixtureValue(
      [HOST, THIRD, ORGANIZER].find(outsiderOf(fixture))
    );
    await expect(
      as(outsider, () =>
        recordCompetitionFixture({
          context: context(comp, fixture.id),
          homeScore: 9,
          awayScore: 0,
        })
      )
    ).rejects.toMatchObject(PERMISSION_DENIED);
    const forged = JSON.parse(JSON.stringify(comp.fixtures));
    const target = forged.find((f: { id: string }) => f.id === fixture.id);
    target.status = "complete";
    target.result = { homeScore: 9, awayScore: 0, completedAt: 1 };
    for (const reporterEntrantIndex of [
      comp.entrants.findIndex((e) => e.ownerUid === outsider),
      comp.entrants.findIndex((e) => e.ownerUid === GUEST),
    ]) {
      await expect(
        updateDoc(leagueRef(outsider, comp.id), {
          fixtures: forged,
          reporterEntrantIndex,
        })
      ).rejects.toMatchObject(PERMISSION_DENIED);
    }
  });

  it("can be reported by the organizer, who need not play in it", async () => {
    const comp = await league();
    const fixture = fixtureValue(
      comp.fixtures.find(
        (f) => ![f.homeEntrantId, f.awayEntrantId].includes(`e-${ORGANIZER}`)
      )
    );
    const updated = await as(ORGANIZER, () =>
      recordCompetitionFixture({
        context: context(comp, fixture.id),
        homeScore: 1,
        awayScore: 0,
      })
    );
    expect(updated.fixtures.find((f) => f.id === fixture.id)?.status).toBe(
      "complete"
    );
  });

  it("cannot fake a bye, or fill a later slot with anyone but a winner", async () => {
    const comp = await league();
    const { fixture } = guestsFixture(comp);
    const bye = JSON.parse(JSON.stringify(comp.fixtures));
    const faked = bye.find((f: { id: string }) => f.id === fixture.id);
    faked.status = "complete";
    faked.result = { homeScore: 0, awayScore: 0, bye: true, completedAt: 0 };
    await expect(updateDoc(leagueRef(GUEST, comp.id), { fixtures: bye })).rejects.toMatchObject(PERMISSION_DENIED);

    const cup = await tournament();
    const fixtures = JSON.parse(JSON.stringify(cup.fixtures));
    const later = fixtures.find(
      (f: { sourceFixtureIds?: string[] }) => f.sourceFixtureIds?.length
    );
    later.homeEntrantId = `e-${GUEST}`;
    await expect(
      updateDoc(doc(dbFor(GUEST), "tournaments", cup.id), { fixtures })
    ).rejects.toMatchObject(PERMISSION_DENIED);

    const emptyFinal = JSON.parse(JSON.stringify(cup.fixtures));
    const final = emptyFinal.find(
      (f: { nextFixtureId?: string }) => !f.nextFixtureId
    );
    final.status = "complete";
    final.result = {
      homeScore: 0,
      awayScore: 0,
      winnerEntrantId: `e-${GUEST}`,
      bye: true,
      completedAt: 0,
    };
    await expect(
      updateDoc(doc(dbFor(GUEST), "tournaments", cup.id), {
        fixtures: emptyFinal,
      })
    ).rejects.toMatchObject(PERMISSION_DENIED);
  });

  it("cannot name a winner the scores do not support, or send one down the wrong branch", async () => {
    const cup = await tournament();
    const ready = cup.fixtures.filter((f) => f.status === "ready");
    const mine = fixtureValue(
      ready.find((f) =>
        [f.homeEntrantId, f.awayEntrantId].includes(`e-${GUEST}`)
      )
    );
    const reporterEntrantIndex = cup.entrants.findIndex(
      (e) => e.ownerUid === GUEST
    );
    const cupRef = doc(dbFor(GUEST), "tournaments", cup.id);
    const write = (edit: (fixtures: EditableFixture[]) => void) => {
      const fixtures = JSON.parse(JSON.stringify(cup.fixtures));
      edit(fixtures);
      return updateDoc(cupRef, { fixtures, reporterEntrantIndex });
    };
    const report = (
      fixtures: EditableFixture[],
      winnerEntrantId: string | null
    ) => {
      const target = fixtureValue(fixtures.find((f) => f.id === mine.id));
      target.status = "complete";
      target.result = {
        homeScore: 2,
        awayScore: 1,
        winnerEntrantId,
        completedAt: 1,
      };
    };

    for (const winner of [mine.awayEntrantId, `e-${THIRD}`]) {
      await expect(
        write((fixtures) => {
          report(fixtures, winner);
        })
      ).rejects.toMatchObject(PERMISSION_DENIED);
    }

    await expect(
      write((fixtures) => {
        report(fixtures, mine.homeEntrantId);
        const next = fixtureValue(
          fixtures.find((f) => f["id"] === mine.nextFixtureId)
        );
        const wrong = otherSlot(mine.nextSlot);
        next[`${wrong}EntrantId`] = mine.homeEntrantId;
      })
    ).rejects.toMatchObject(PERMISSION_DENIED);
  });

  it("cannot advance anyone from an unfinished fixture, or jam a slot", async () => {
    const cup = await tournament();
    const cupRef = doc(dbFor(GUEST), "tournaments", cup.id);
    const source = fixtureValue(
      cup.fixtures.find((f) => readyToAdvance(f))
    );
    const slot = `${String(source.nextSlot)}EntrantId`;
    const unfinished = JSON.parse(JSON.stringify(cup.fixtures));
    unfinished.find((f: { id: string }) => f.id === source.id).result = {
      homeScore: 0,
      awayScore: 0,
      winnerEntrantId: `e-${THIRD}`,
      completedAt: 1,
    };
    unfinished.find((f: { id: string }) => f.id === source.nextFixtureId)[
      slot
    ] = `e-${THIRD}`;
    await expect(updateDoc(cupRef, { fixtures: unfinished })).rejects.toMatchObject(PERMISSION_DENIED);

    const jammed = JSON.parse(JSON.stringify(cup.fixtures));
    jammed.find((f: { id: string }) => f.id === source.nextFixtureId)[slot] =
      "";
    await expect(updateDoc(cupRef, { fixtures: jammed })).rejects.toMatchObject(PERMISSION_DENIED);
  });

  it("cannot store a far-future stamp when hosting or joining", async () => {
    const stamp = Date.now() + 3_600_000;
    const ref = game(STRANGER, "FUTURE");
    await expect(
      setDoc(ref, {
        code: "FUTURE",
        hostUid: STRANGER,
        guestUid: null,
        status: "lobby",
        settings: DEFAULT_SETTINGS,
        players: { [STRANGER]: { uid: STRANGER, lastSeen: stamp } },
      })
    ).rejects.toMatchObject(PERMISSION_DENIED);
    const code = await openLobby();
    const {players} = await stored(code);
    await expect(
      updateDoc(game(STRANGER, code), {
        guestUid: STRANGER,
        players: {
          ...players,
          [STRANGER]: { uid: STRANGER, lastSeen: stamp },
        },
      })
    ).rejects.toMatchObject(PERMISSION_DENIED);
  });

  it("cannot rewrite a played result", async () => {
    const comp = await league();
    const { fixture } = guestsFixture(comp);
    await as(GUEST, () =>
      recordCompetitionFixture({
        context: context(comp, fixture.id),
        homeScore: 2,
        awayScore: 1,
      })
    );
    const currentSnapshot = await getDoc(leagueRef(ADMIN, comp.id));
    const current_ = currentSnapshot.data() as LeagueDoc;
    const fixtures = structuredClone(current_.fixtures);
    fixtureValue(
      fixtureValue(fixtures.find((f) => f.id === fixture.id)).result
    ).homeScore = 9;
    await expect(updateDoc(leagueRef(GUEST, comp.id), { fixtures })).rejects.toMatchObject(PERMISSION_DENIED);
  });

  it("cannot change a pairing, or add or remove a fixture", async () => {
    const comp = await league();
    const fixtures = JSON.parse(JSON.stringify(comp.fixtures));
    fixtures[0].homeEntrantId = `e-${THIRD}`;
    await expect(updateDoc(leagueRef(GUEST, comp.id), { fixtures })).rejects.toMatchObject(PERMISSION_DENIED);
    await expect(
      updateDoc(leagueRef(GUEST, comp.id), {
        fixtures: JSON.parse(JSON.stringify(comp.fixtures.slice(1))),
      })
    ).rejects.toMatchObject(PERMISSION_DENIED);
  });

  it("cannot touch another coach's entrant or the list of entrants", async () => {
    const comp = await league();
    const others = structuredClone(comp.entrants);
    fixtureValue(others.find((e) => e.ownerUid === HOST)).withdrawn = true;
    await expect(updateDoc(leagueRef(GUEST, comp.id), { entrants: others })).rejects.toMatchObject(PERMISSION_DENIED);
    await expect(
      updateDoc(leagueRef(GUEST, comp.id), {
        entrants: comp.entrants.slice(1),
      })
    ).rejects.toMatchObject(PERMISSION_DENIED);
    const handedOver = structuredClone(comp.entrants);
    fixtureValue(handedOver.find((e) => e.ownerUid === GUEST)).ownerUid =
      HOST;
    await expect(
      updateDoc(leagueRef(GUEST, comp.id), { entrants: handedOver })
    ).rejects.toMatchObject(PERMISSION_DENIED);
  });

  it("cannot change who organizes or takes part", async () => {
    const comp = await league();
    await expect(
      updateDoc(leagueRef(GUEST, comp.id), { organizerUid: GUEST })
    ).rejects.toMatchObject(PERMISSION_DENIED);
    await expect(
      updateDoc(leagueRef(GUEST, comp.id), { participantUids: [GUEST] })
    ).rejects.toMatchObject(PERMISSION_DENIED);
  });

  it("gains nothing from writing false standings, status or a champion", async () => {
    const comp = await league();
    await updateDoc(leagueRef(GUEST, comp.id), {
      status: "complete",
      standings: [{ entrantId: `e-${GUEST}`, points: 99 }],
    });
    const read = await as(GUEST, () => getCompetition("league", comp.id));
    expect(read?.status).toBe("active");
    expect(read?.standings.map((row) => row.points)).toEqual([0, 0, 0, 0]);

    const cup = await tournament();
    await updateDoc(doc(dbFor(GUEST), "tournaments", cup.id), {
      championEntrantId: `e-${GUEST}`,
    });
    const cupRead = await as(GUEST, () =>
      getCompetition("tournament", cup.id)
    );
    expect(
      (cupRead as TournamentDoc | null)?.championEntrantId
    ).toBeUndefined();
  });

  it("can do anything to it as organizer, and nothing as an outsider", async () => {
    const comp = await league();
    await updateDoc(leagueRef(ORGANIZER, comp.id), { name: "Renamed" });
    await expect(
      updateDoc(leagueRef(STRANGER, comp.id), { status: "complete" })
    ).rejects.toMatchObject(PERMISSION_DENIED);
  });
});

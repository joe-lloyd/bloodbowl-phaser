import { beforeEach, describe, expect, it, vi } from "vitest";

const signedIn: { uid: string } = { uid: "" };

vi.mock("../../../src/firebase/config", () => ({
  isFirebaseConfigured: vi.fn(() => false),
  getDb: vi.fn(),
}));
vi.mock("../../../src/firebase/auth", () => ({
  getCurrentUser: () => (signedIn.uid ? { uid: signedIn.uid } : null),
}));

import { fixtureContext } from "../../../src/competition/fixtureContext";
import { startLeaguePlayOffs } from "../../../src/competition/leaguePlayOffs";
import { getCompetition } from "../../../src/competition/repository";
import { recordCompetitionFixture } from "../../../src/competition/resultRecording";
import { fixtureValue } from "../../../src/testing/fixtureValue";
import { ORGANIZER, finishedOnlineLeague } from "../../utils/finishedLeague";

async function report(id: string, fixtureId: string): Promise<void> {
  const competition = fixtureValue(await getCompetition("tournament", id));
  await recordCompetitionFixture({
    context: fixtureContext({ competition, fixtureId, playedVia: "reported" }),
    homeScore: 1,
    awayScore: 0,
  });
}

describe("an online play-off's third-place game", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it("takes both semi-final losers when a coach reports one semi and the organizer the other", async () => {
    const { league } = await finishedOnlineLeague();
    const { playOffs } = await startLeaguePlayOffs(league);
    const [first, second] = playOffs.fixtures.filter((fixture) => fixture.round === 1);

    signedIn.uid = "amy-uid";
    await report(playOffs.id, fixtureValue(first).id);
    const waiting = fixtureValue(await getCompetition("tournament", playOffs.id));
    expect(waiting.fixtures.find((fixture) => fixture.thirdPlace)?.homeEntrantId).toBeNull();

    signedIn.uid = ORGANIZER;
    await report(playOffs.id, fixtureValue(second).id);

    const after = fixtureValue(await getCompetition("tournament", playOffs.id));
    const third = fixtureValue(after.fixtures.find((fixture) => fixture.thirdPlace));
    expect([third.homeEntrantId, third.awayEntrantId]).toEqual([
      fixtureValue(first).awayEntrantId,
      fixtureValue(second).awayEntrantId,
    ]);
    expect(third.status).toBe("ready");
    expect(third.result).toBeUndefined();
  });
});

import { beforeEach, describe, expect, it } from "vitest";
import type { Invite } from "../../src/boundary/social";
import {
  fixturePartner,
  partnerInvite,
  rememberFixturePartner,
} from "../../src/social/fixturePartner";

const HOUR = 60 * 60_000;
const STARTED = 1_000_000;

const semiFinal = {
  hostUid: "joe",
  guestUid: "dad",
  players: {
    joe: { uid: "joe", displayName: "Joe", team: null, ready: true },
    dad: { uid: "dad", displayName: "Dad", team: null, ready: true },
  },
  competitionContext: { competitionType: "tournament" as const, competitionId: "cup", fixtureId: "semi-1" },
};

describe("the coach from the last fixture", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it("is kept by both browsers for twelve hours, and only the guest waits for the next game", () => {
    rememberFixturePartner(semiFinal, "dad", STARTED);
    rememberFixturePartner(semiFinal, "joe", STARTED);

    expect(fixturePartner("dad", "cup", STARTED + HOUR)).toEqual({
      competitionId: "cup",
      uid: "joe",
      name: "Joe",
      waits: true,
      since: STARTED,
    });
    expect(fixturePartner("joe", "cup", STARTED + HOUR)).toMatchObject({ uid: "dad", waits: false });
    expect(fixturePartner("dad", "league", STARTED + HOUR)).toBeNull();
    expect(fixturePartner("dad", "cup", STARTED + 12 * HOUR)).toBeNull();
  });

  const partner = { competitionId: "cup", uid: "joe", name: "Joe", waits: true, since: STARTED };
  const match = { kind: "match" as const, fromUid: "joe", toUid: "dad", code: "NEXT01", createdAt: STARTED + HOUR };
  const fixture = {
    ...match,
    kind: "fixture" as const,
    competitionType: "tournament" as const,
    competitionId: "cup",
    competitionName: "Family Cup",
    fixtureId: "final",
  };

  it.each<[string, Invite, boolean]>([
    ["a match invite sent after the last game started", match, true],
    ["a fixture invite in the same competition", fixture, true],
    ["a fixture invite in another competition", { ...fixture, competitionId: "league" }, false],
    ["an invite from another coach", { ...match, fromUid: "uncle" }, false],
    ["an invite sent before the last game started", { ...match, createdAt: STARTED - 1 }, false],
    ["an invite to sign up for a competition", {
      kind: "competition",
      fromUid: "joe",
      toUid: "dad",
      competitionType: "tournament",
      competitionId: "cup",
      competitionName: "Family Cup",
      createdAt: STARTED + HOUR,
    }, false],
  ])("follows %s: %s", (_case, invite, follows) => {
    expect(partnerInvite([invite], partner) === invite).toBe(follows);
  });
});

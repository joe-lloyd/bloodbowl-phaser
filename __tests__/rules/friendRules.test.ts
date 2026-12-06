import type * as AuthSdk from "firebase/auth";
import type * as FirestoreSdk from "firebase/firestore";
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  query,
  setDoc,
  where,
} from "firebase/firestore";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { fixtureValue } from "../../src/testing/fixtureValue";
import {
  ADMIN,
  as,
  closeEmulatorApps,
  dbFor,
  PERMISSION_DENIED,
  loadRules,
  uniqueUid,
} from "./emulator";

vi.mock("firebase/firestore", async (importOriginal) => {
  const real = await importOriginal<typeof FirestoreSdk>();
  const { appFirestore } = await import("./edge");
  return { ...real, getFirestore: appFirestore(real.getFirestore) };
});

vi.mock("firebase/auth", async (importOriginal) => {
  const real = await importOriginal<typeof AuthSdk>();
  const { watchSignedIn } = await import("./edge");
  return { ...real, onAuthStateChanged: watchSignedIn };
});

import {
  ensureCoachProfile,
  findCoachByFriendCode,
  getCoachName,
  setCoachName,
} from "../../src/firebase/coaches";
import {
  acceptFriend,
  removeFriendship,
  requestFriend,
} from "../../src/firebase/friends";
import {
  acceptLobbyInvite,
  dismissInvite,
  inviteFriendToMatch,
  sendMatchInvite,
} from "../../src/firebase/invites";
import { createLobby, fetchLobby, joinLobby } from "../../src/firebase/lobby";
import { friendshipKey } from "../../src/social/friends";
import { readFriendship, readInvite } from "../../src/boundary/social";
import { configureFirebase } from "./edge";

configureFirebase();

function matchInvite(invite: ReturnType<typeof readInvite> | undefined) {
  if (invite?.kind !== "match") throw new Error("no match invite");
  return invite;
}

afterEach(() => {
  vi.useRealTimers();
});

async function friends(): Promise<[string, string]> {
  const alice = uniqueUid("alice");
  const bob = uniqueUid("bob");
  await as(alice, () => requestFriend({ me: alice, other: bob }));
  await as(bob, () => acceptFriend(friendshipKey(alice, bob)));
  return [alice, bob];
}

async function friendshipStatus(a: string, b: string) {
  const snapshot = await getDoc(
    doc(dbFor(ADMIN), "friendships", friendshipKey(a, b))
  );
  return snapshot.exists() ? readFriendship(snapshot.data()).status : undefined;
}

beforeAll(loadRules);
afterAll(closeEmulatorApps);

describe("a coach profile", () => {
  it("gets a friend code that finds the coach and stays the same", async () => {
    const alice = uniqueUid("alice");
    const profile = await as(alice, () => ensureCoachProfile(alice));

    expect(profile.friendCode).toMatch(/^[A-HJ-NP-Z2-9]{8}$/);
    expect(
      await as(uniqueUid("bob"), () =>
        findCoachByFriendCode(profile.friendCode)
      )
    ).toBe(alice);
    const coach = await as(alice, () => ensureCoachProfile(alice));
    expect(coach.friendCode).toBe(profile.friendCode);
  });

  it("is made once when two pages ask for it at the same moment", async () => {
    const alice = uniqueUid("alice");
    const [first, second] = await Promise.all([
      as(alice, () => ensureCoachProfile(alice)),
      as(alice, () => ensureCoachProfile(alice)),
    ]);

    expect(second.friendCode).toBe(first.friendCode);
    const coach = await as(alice, () => ensureCoachProfile(alice));
    expect(coach.friendCode).toBe(first.friendCode);
  });

  it("keeps the name a coach chose before profiles existed", async () => {
    const alice = uniqueUid("alice");
    await setDoc(doc(dbFor(alice), "users", alice), {
      coachName: "Grim Gutrot",
    });

    const coach = await as(alice, () => ensureCoachProfile(alice));
    expect(coach.coachName).toBe("Grim Gutrot");
    await as(alice, () => setCoachName(alice, "Snotling Sam"));
    expect(await as(alice, () => getCoachName(alice))).toBe("Snotling Sam");
  });

  it("fits a long name saved before profiles existed, and still takes a new one", async () => {
    const alice = uniqueUid("alice");
    await setDoc(doc(dbFor(alice), "users", alice), {
      coachName: "Grimgor Ironhide, Da Biggest Boss of Da Black Crag Boyz",
    });

    const coach = await as(alice, () => ensureCoachProfile(alice));
    expect(coach.coachName).toBe("Grimgor Ironhide, Da Biggest Boss of Da");
    await as(alice, () => setCoachName(alice, "Grim"));
    expect(await as(alice, () => getCoachName(alice))).toBe("Grim");
  });

  it("keeps a character whole when a name is cut to fit", async () => {
    const alice = uniqueUid("alice");
    const family = "👨‍👩‍👧";
    await setDoc(doc(dbFor(alice), "users", alice), {
      coachName: `${"A".repeat(39)}🏈 and more`,
    });

    const coach = await as(alice, () => ensureCoachProfile(alice));
    expect(coach.coachName).toBe(`${"A".repeat(39)}🏈`);
    await as(alice, () => setCoachName(alice, `${"B".repeat(39)}${family}${family}`));
    expect(await as(alice, () => getCoachName(alice))).toBe(`${"B".repeat(39)}${family}`);
  });

  it("fits forty wide characters into what the rules accept", async () => {
    const alice = uniqueUid("alice");
    const family = "👨‍👩‍👧‍👦";
    await setDoc(doc(dbFor(alice), "users", alice), {
      coachName: family.repeat(40),
    });

    const coach = await as(alice, () => ensureCoachProfile(alice));
    expect(coach.coachName).toBe(family.repeat(8));
    await as(alice, () => setCoachName(alice, family.repeat(40)));
    expect(await as(alice, () => getCoachName(alice))).toBe(family.repeat(8));
  });

  it("is written only by its coach, and a code only claimed for yourself", async () => {
    const alice = uniqueUid("alice");
    const mallory = uniqueUid("mallory");
    const profile = await as(alice, () => ensureCoachProfile(alice));

    await expect(
      setDoc(doc(dbFor(mallory), "coaches", alice), {
        ...profile,
        coachName: "Hacked",
      })
    ).rejects.toMatchObject(PERMISSION_DENIED);
    await expect(
      setDoc(doc(dbFor(mallory), "friendCodes", "ZZZZ2222"), { uid: alice })
    ).rejects.toMatchObject(PERMISSION_DENIED);
    await expect(getDocs(collection(dbFor(mallory), "coaches"))).rejects.toMatchObject(PERMISSION_DENIED);
    await expect(getDocs(collection(dbFor(mallory), "friendCodes"))).rejects.toMatchObject(PERMISSION_DENIED);
  });
});

describe("a friendship", () => {
  it("is accepted by the coach who was asked, not by the one who asked", async () => {
    const alice = uniqueUid("alice");
    const bob = uniqueUid("bob");

    expect(await as(alice, () => requestFriend({ me: alice, other: bob }))).toBe(
      "requested"
    );
    await expect(as(alice, () => acceptFriend(friendshipKey(alice, bob)))).rejects.toMatchObject(PERMISSION_DENIED);
    await as(bob, () => acceptFriend(friendshipKey(alice, bob)));

    expect(await friendshipStatus(alice, bob)).toBe("accepted");
  });

  it("forms when both coaches ask each other", async () => {
    const alice = uniqueUid("alice");
    const bob = uniqueUid("bob");
    await as(alice, () => requestFriend({ me: alice, other: bob }));

    expect(await as(bob, () => requestFriend({ me: bob, other: alice }))).toBe(
      "accepted"
    );
    expect(await friendshipStatus(alice, bob)).toBe("accepted");
  });

  it("is hidden from other coaches, who cannot end it or forge one", async () => {
    const [alice, bob] = await friends();
    const carol = uniqueUid("carol");
    const key = friendshipKey(alice, bob);

    await expect(getDoc(doc(dbFor(carol), "friendships", key))).rejects.toMatchObject(PERMISSION_DENIED);
    await expect(deleteDoc(doc(dbFor(carol), "friendships", key))).rejects.toMatchObject(PERMISSION_DENIED);
    await expect(
      getDocs(
        query(
          collection(dbFor(carol), "friendships"),
          where("uids", "array-contains", alice)
        )
      )
    ).rejects.toMatchObject(PERMISSION_DENIED);
    await expect(
      setDoc(
        doc(dbFor(carol), "friendships", friendshipKey(alice, carol)),
        {
          uids: [alice, carol].sort((a, b) => a.localeCompare(b)),
          requesterUid: alice,
          status: "accepted",
          createdAt: Date.now(),
        }
      )
    ).rejects.toMatchObject(PERMISSION_DENIED);
  });

  it("lists for either coach, and either can end it", async () => {
    const [alice, bob] = await friends();
    const listed = await getDocs(
      query(
        collection(dbFor(bob), "friendships"),
        where("uids", "array-contains", bob)
      )
    );
    expect(listed.docs.map((entry) => entry.id)).toEqual([
      friendshipKey(alice, bob),
    ]);

    await as(alice, () => removeFriendship(friendshipKey(alice, bob)));
    expect(await friendshipStatus(alice, bob)).toBeUndefined();
  });
});

describe("a match invite", () => {
  it("brings a friend straight into the host's lobby", async () => {
    const [alice, bob] = await friends();
    const code = await as(alice, () =>
      inviteFriendToMatch({ fromUid: alice, toUid: bob })
    );
    const inbox = await getDocs(
      query(collection(dbFor(bob), "invites"), where("toUid", "==", bob))
    );
    expect(inbox.docs.map((entry) => entry.data())).toEqual([
      expect.objectContaining({ kind: "match", fromUid: alice, code }),
    ]);

    const invite = matchInvite(inbox.docs.map((entry) => readInvite(entry.data()))[0]);
    const joined = await as(bob, () => acceptLobbyInvite(invite));

    expect(joined).toBe(code);
    const lobby = await as(alice, () => fetchLobby(code));
    expect(lobby?.guestUid).toBe(bob);
    const remaining = await getDocs(
      query(collection(dbFor(bob), "invites"), where("toUid", "==", bob))
    );
    expect(remaining.size).toBe(0);
  });

  it("reuses the host's open lobby for a second friend", async () => {
    const [alice, bob] = await friends();
    const carol = uniqueUid("carol");
    await as(alice, () => requestFriend({ me: alice, other: carol }));
    await as(carol, () => acceptFriend(friendshipKey(alice, carol)));

    const first = await as(alice, () =>
      inviteFriendToMatch({ fromUid: alice, toUid: bob })
    );
    const second = await as(alice, () =>
      inviteFriendToMatch({ fromUid: alice, toUid: carol })
    );
    expect(second).toBe(first);
  });

  it("is shared when the host invites two friends at once", async () => {
    const [alice, bob] = await friends();
    const carol = uniqueUid("carol");
    await as(alice, () => requestFriend({ me: alice, other: carol }));
    await as(carol, () => acceptFriend(friendshipKey(alice, carol)));

    const codes = await as(alice, () =>
      Promise.all([
        inviteFriendToMatch({ fromUid: alice, toUid: bob }),
        inviteFriendToMatch({ fromUid: alice, toUid: carol }),
      ])
    );
    expect(codes[1]).toBe(codes[0]);
  });

  it("cannot pull a coach out of a match they are playing", async () => {
    const [alice, bob] = await friends();
    const { code } = await as(alice, () => createLobby(alice, "Alice"));
    await setDoc(doc(dbFor(ADMIN), "users", bob), { activeMatchCode: "PLAYIN" });
    await setDoc(doc(dbFor(ADMIN), "games", "PLAYIN"), {
      code: "PLAYIN",
      hostUid: bob,
      guestUid: alice,
      status: "active",
      settings: { turnSeconds: 0, timeoutBankMs: 0, progressionEnabled: false },
      players: {},
      createdAt: null,
    });

    await expect(
      as(bob, () =>
        acceptLobbyInvite({ kind: "match", fromUid: alice, toUid: bob, code, createdAt: 1 })
      )
    ).rejects.toThrow("Finish your current match before accepting an invite.");
    const lobby = await as(alice, () => fetchLobby(code));
    expect(lobby?.guestUid).toBeNull();
  });

  it("cannot pull a coach away from a coach seated with them", async () => {
    const [alice, bob] = await friends();
    const carol = uniqueUid("carol");
    const { code } = await as(alice, () => createLobby(alice, "Alice"));
    const own = await as(bob, () => createLobby(bob, "Bob"));
    await as(carol, () => joinLobby(own.code, carol, "Carol"));

    await expect(
      as(bob, () =>
        acceptLobbyInvite({ kind: "match", fromUid: alice, toUid: bob, code, createdAt: 1 })
      )
    ).rejects.toThrow("Leave your current game before accepting an invite.");
    const lobby = await as(alice, () => fetchLobby(code));
    expect(lobby?.guestUid).toBeNull();
  });

  it("closes the empty lobby the coach was hosting when they accept", async () => {
    const [alice, bob] = await friends();
    const { code } = await as(alice, () => createLobby(alice, "Alice"));
    const own = await as(bob, () => createLobby(bob, "Bob"));

    await as(bob, () =>
      acceptLobbyInvite({ kind: "match", fromUid: alice, toUid: bob, code, createdAt: 1 })
    );
    expect(await as(bob, () => fetchLobby(own.code))).toBeNull();
    const lobby = await as(alice, () => fetchLobby(code));
    expect(lobby?.guestUid).toBe(bob);
  });

  it("is cleared only if it is still the one the coach answered", async () => {
    const [alice, bob] = await friends();
    const first = await as(alice, () => createLobby(alice, "Alice"));
    await as(alice, () => sendMatchInvite({ fromUid: alice, toUid: bob, code: first.code }));
    const answeredSnapshot = await getDocs(
      query(collection(dbFor(bob), "invites"), where("toUid", "==", bob))
    );
    const answered = fixtureValue(answeredSnapshot.docs.map((entry) => readInvite(entry.data()))[0]);
    await new Promise((resolve) => setTimeout(resolve, 5));
    await as(alice, () => sendMatchInvite({ fromUid: alice, toUid: bob, code: "NEWONE" }));

    await as(bob, () => dismissInvite(answered));
    const left = await getDocs(query(collection(dbFor(bob), "invites"), where("toUid", "==", bob)));
    expect(left.docs.map((entry) => readInvite(entry.data()))).toEqual([
      expect.objectContaining({ code: "NEWONE" }),
    ]);
    await as(bob, () => dismissInvite(answered));
  });

  it("is cleared without touching a replacement sent in the same millisecond", async () => {
    const [alice, bob] = await friends();
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(1_700_000_000_000);
    await as(alice, () => sendMatchInvite({ fromUid: alice, toUid: bob, code: "FIRST1" }));
    const answeredSnapshot = await getDocs(
      query(collection(dbFor(bob), "invites"), where("toUid", "==", bob))
    );
    const answered = fixtureValue(answeredSnapshot.docs.map((entry) => readInvite(entry.data()))[0]);
    await as(alice, () => sendMatchInvite({ fromUid: alice, toUid: bob, code: "SECOND" }));
    await as(bob, () => dismissInvite(answered));
    const left = await getDocs(query(collection(dbFor(bob), "invites"), where("toUid", "==", bob)));
    expect(left.docs.map((entry) => readInvite(entry.data()))).toEqual([
      expect.objectContaining({ code: "SECOND", createdAt: 1_700_000_000_000 }),
    ]);
  });

  it("goes only to friends, and only the two coaches can see it", async () => {
    const [alice, bob] = await friends();
    const carol = uniqueUid("carol");
    const { code } = await as(alice, () => createLobby(alice, "Alice"));

    await expect(
      as(alice, () => sendMatchInvite({ fromUid: alice, toUid: carol, code }))
    ).rejects.toMatchObject(PERMISSION_DENIED);
    await as(alice, () => sendMatchInvite({ fromUid: alice, toUid: bob, code }));
    await expect(
      getDocs(
        query(collection(dbFor(carol), "invites"), where("toUid", "==", bob))
      )
    ).rejects.toMatchObject(PERMISSION_DENIED);
    await expect(
      as(carol, () => sendMatchInvite({ fromUid: alice, toUid: bob, code }))
    ).rejects.toMatchObject(PERMISSION_DENIED);
  });

  it("stops once the coaches are no longer friends", async () => {
    const [alice, bob] = await friends();
    const { code } = await as(alice, () => createLobby(alice, "Alice"));
    await as(bob, () => removeFriendship(friendshipKey(alice, bob)));

    await expect(
      as(alice, () => sendMatchInvite({ fromUid: alice, toUid: bob, code }))
    ).rejects.toMatchObject(PERMISSION_DENIED);
  });
});

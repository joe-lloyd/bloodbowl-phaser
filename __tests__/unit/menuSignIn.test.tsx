import type * as ConfigModule from "../../src/firebase/config";
import type * as LobbyModule from "../../src/firebase/lobby";
import type * as CoachesModule from "../../src/firebase/coaches";
import type * as FriendsModule from "../../src/firebase/friends";
import type * as InvitesModule from "../../src/firebase/invites";
import { fixtureValue } from "../../src/testing/fixtureValue";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import {
  Link,
  MemoryRouter,
  Route,
  Routes,
  useLocation,
} from "react-router-dom";
import { FirebaseError } from "firebase/app";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CoachPage } from "../../src/ui/components/menu/CoachPage";
import { MenuShell } from "../../src/ui/components/menu/MenuShell";
import { PlayHome } from "../../src/ui/components/menu/PlayHome";

const sdk = vi.hoisted(() => {
  interface FakeUser {
    uid: string;
    displayName: null;
    email: string;
    emailVerified: boolean;
    photoURL: null;
  }
  interface Deferred<T> {
    resolve: (value: T) => void;
    reject: (error: Error) => void;
  }
  const deferred = <T,>(list: Deferred<T>[]) =>
    new Promise<T>((resolve, reject) => {
      list.push({ resolve, reject });
    });
  interface FakeAuthState {
    current: FakeUser | null;
    onChange: (user: FakeUser | null) => void;
    popups: Deferred<{ user: FakeUser }>[];
    links: Deferred<void>[];
  }
  const state: FakeAuthState = {
    current: null,
    onChange: () => {},
    popups: new Array<Deferred<{ user: FakeUser }>>(),
    links: new Array<Deferred<void>>(),
  };
  const announce = (user: FakeUser | null) => {
    state.current = user;
    state.onChange(user);
  };
  const coach = (email: string): FakeUser => ({
    uid: `uid-${email}`,
    displayName: null,
    email,
    emailVerified: false,
    photoURL: null,
  });
  return { state, announce, coach, deferred };
});

vi.mock("../../src/firebase/config", async (importOriginal) => ({
  ...(await importOriginal<typeof ConfigModule>()),
  isFirebaseConfigured: () => true,
  getFirebaseAuth: () => ({
    get currentUser() {
      return sdk.state.current;
    },
  }),
}));

vi.mock("firebase/auth", () => ({
  GoogleAuthProvider: class {},
  onAuthStateChanged: (_auth: unknown, listener: (user: unknown) => void) => {
    sdk.state.onChange = listener;
    listener(sdk.state.current);
  },

  signInWithPopup: () => sdk.deferred(sdk.state.popups),
  createUserWithEmailAndPassword: async (_auth: unknown, email: string) => {
    const user = sdk.coach(email);
    sdk.announce(user);
    return { user };
  },
  sendEmailVerification: () => sdk.deferred(sdk.state.links),
  signInWithEmailAndPassword: vi.fn(),
  sendPasswordResetEmail: vi.fn(),
  signOut: async () => {
    sdk.announce(null);
  },
}));

vi.mock("../../src/firebase/lobby", async (importOriginal) => ({
  ...(await importOriginal<typeof LobbyModule>()),
  getActiveMatchCode: () => Promise.resolve(null),
}));

vi.mock("../../src/firebase/friends", async (importOriginal) => ({
  ...(await importOriginal<typeof FriendsModule>()),
  subscribeFriendships: () => () => undefined,
}));

vi.mock("../../src/firebase/invites", async (importOriginal) => ({
  ...(await importOriginal<typeof InvitesModule>()),
  subscribeInvites: () => () => undefined,
}));

vi.mock("../../src/firebase/coaches", async (importOriginal) => ({
  ...(await importOriginal<typeof CoachesModule>()),
  getCoachName: () => Promise.resolve(null),
}));

function Elsewhere() {
  return (
    <>
      <div data-testid="where">{useLocation().pathname}</div>
      <Link to="/coach">Back</Link>
    </>
  );
}

function typeInto(input: HTMLInputElement, value: string) {
  fixtureValue(fixtureValue(Object.getOwnPropertyDescriptor(
    HTMLInputElement.prototype,
    "value"
  )).set).call(input, value);
  input.dispatchEvent(new Event("input", { bubbles: true }));
}

const TOO_MANY = new FirebaseError("auth/too-many-requests", "quota");

describe("signing in from the menu", () => {
  let container: HTMLDivElement;
  let root: Root;

  const click = (name: string) =>
    act(async () => {
      const target = [...container.querySelectorAll("button, a")].find(
        (b) => b.textContent?.trim() === name
      );
      if (!target) throw new Error(`nothing to click called ${name}`);
      (target as HTMLElement).click();
    });
  const dialog = () =>
    container.querySelector('[data-testid="sign-in-dialog"]');
  const where = () =>
    container.querySelector('[data-testid="where"]')?.textContent ?? "/";
  const createAccount = async (email = "coach@example.com") => {
    await click("New here? Create an account");
    await act(async () => {
      typeInto(fixtureValue(container.querySelector('input[type="email"]')), email);
      typeInto(
        fixtureValue(container.querySelector('input[type="password"]')),
        "tackle-zone-7"
      );
    });
    await act(async () => {
      fixtureValue(container
        .querySelector(':scope [data-testid="sign-in-dialog"] form'))
        .dispatchEvent(
          new Event("submit", { bubbles: true, cancelable: true })
        );
    });
  };

  const mount = (path: string) =>
    act(async () => {
      root.render(
        <MemoryRouter initialEntries={[path]}>
          <Routes>
            <Route element={<MenuShell />}>
              <Route path="/" element={<PlayHome />} />
              <Route path="/coach" element={<CoachPage />} />
            </Route>
            <Route path="*" element={<Elsewhere />} />
          </Routes>
        </MemoryRouter>
      );
    });

  beforeEach(() => {
    sdk.announce(null);
    sdk.state.popups.length = 0;
    sdk.state.links.length = 0;
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
  });

  afterEach(async () => {
    await act(async () => {
      root.unmount();
    });
    container.remove();
  });

  const hasClubMenu = () =>
    [...container.querySelectorAll(":scope nav a")].some(
      (link) => link.textContent.trim() === "Clubs"
    );

  it("shows the Clubs section only to an admin", async () => {
    await mount("/");
    expect(hasClubMenu()).toBe(false);

    vi.stubEnv("VITE_ADMIN_EMAILS", "admin@example.com");
    act(() => {
      sdk.announce(sdk.coach("coach@example.com"));
    });
    expect(hasClubMenu()).toBe(false);

    act(() => {
      sdk.announce({ ...sdk.coach("admin@example.com"), emailVerified: true });
    });
    expect(hasClubMenu()).toBe(true);
    vi.unstubAllEnvs();
  });

  it("lets a cancelled sign-in finish late without closing the next one", async () => {
    await mount("/");
    await click("Open games");
    await click("Sign in with Google");
    await click("Cancel");
    expect(dialog()).toBeNull();

    await click("Open games");
    expect(dialog()).not.toBeNull();

    const late = sdk.coach("late@example.com");
    await act(async () => {
      fixtureValue(sdk.state.popups[0]).resolve({ user: late });
    });
    expect(dialog()).not.toBeNull();

    await act(async () => {
      sdk.announce(late);
    });
    expect(where()).toBe("/online/join");
  });

  it("says when the link to confirm a new email did not send, and sends it again", async () => {
    await mount("/coach");
    await click("Sign in");
    await createAccount();
    await act(async () => {
      fixtureValue(sdk.state.links[0]).reject(TOO_MANY);
    });

    expect(dialog()).toBeNull();
    expect(container.textContent).toContain(
      "The link to confirm your email did not send: Too many tries. Wait a minute and try again."
    );

    await click("Send the link again");
    await act(async () => {
      fixtureValue(sdk.state.links[1]).resolve();
    });
    expect(container.textContent).toContain(
      "A new link to confirm your email is on its way."
    );
  });

  it("reports only the newest send when two overlap", async () => {
    await mount("/coach");
    await click("Sign in");
    await createAccount();

    await click("Send the link again");
    await act(async () => {
      fixtureValue(sdk.state.links[1]).resolve();
    });
    await act(async () => {
      fixtureValue(sdk.state.links[0]).reject(TOO_MANY);
    });

    expect(container.textContent).toContain(
      "A new link to confirm your email is on its way."
    );
  });

  it("keeps another account's late send off the coach signed in now", async () => {
    await mount("/coach");
    await click("Sign in");
    await createAccount("first@example.com");
    await act(async () => {
      fixtureValue(sdk.state.links[0]).resolve();
    });
    await click("Send the link again");
    await click("Sign out");

    await click("Sign in");
    await createAccount("second@example.com");
    await act(async () => {
      fixtureValue(sdk.state.links[2]).reject(TOO_MANY);
    });

    await act(async () => {
      fixtureValue(sdk.state.links[1]).resolve();
    });

    expect(container.textContent).toContain(
      "The link to confirm your email did not send"
    );
  });

  it("still reports a failed link after joining has moved on", async () => {
    await mount("/");
    await click("Open games");
    await createAccount();

    expect(where()).toBe("/online/join");

    await act(async () => {
      fixtureValue(sdk.state.links[0]).reject(TOO_MANY);
    });
    await click("Back");
    expect(container.textContent).toContain(
      "The link to confirm your email did not send"
    );
  });
});

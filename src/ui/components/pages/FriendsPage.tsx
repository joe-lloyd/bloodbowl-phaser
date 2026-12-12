import { SignInPrompt } from "../menu/SignInGate";
import { useEffect, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { parseFriendCode } from "../../../boundary/social";
import {
  displayName,
  ensureCoachProfile,
  findCoachByFriendCode,
  getCoachProfile,
} from "../../../firebase/coaches";
import {
  acceptFriend,
  type FriendRequestOutcome,
  removeFriendship,
  requestFriend,
} from "../../../firebase/friends";
import { inviteFriendToMatch } from "../../../firebase/invites";
import { formatFriendCode, isOnline } from "../../../social/friends";
import { useAuth } from "../../hooks/useAuth";
import {
  type FriendRow,
  useCoachProfiles,
  useFriends,
  useNow,
} from "../../hooks/useSocial";
import {
  HudButton,
  Notice,
  hudButtonClass,
  PageShell,
  Panel,
} from "../componentWarehouse/HudKit";
import { InviteInbox } from "../social/InviteInbox";
import { errorText } from "../../errorText";
import { LibraryDialog } from "../menu/LibraryDialog";
import { CoachAvatar } from "../menu/MenuNav";
import { LibraryHeader } from "../menu/TeamCard";
import "../social/friends.css";

type Feedback = { tone: "good" | "bad"; text: string } | null;

const OUTCOME_TEXT: Record<FriendRequestOutcome, (name: string) => string> = {
  requested: (name) => `Friend request sent to ${name}.`,
  accepted: (name) => `You and ${name} are now friends.`,
  already: (name) => `You have already asked ${name}, or you are friends.`,
};

export function FriendsPage() {
  const { user } = useAuth();
  if (!user) return <PageShell><SignInPrompt purpose="friends" /></PageShell>;
  return <FriendsBody key={user.uid} uid={user.uid} />;
}

function FriendsBody({ uid }: { uid: string }) {
  const [params] = useSearchParams();
  const requestsOnly = params.get("view") === "requests";
  const friends = useFriends(uid);
  const accepted = friends.filter((row) => row.kind === "friend");
  const requests = friends.filter((row) => row.kind !== "friend");
  const [error, setError] = useState("");
  const [feedback, setFeedback] = useState<Feedback>(null);

  useEffect(() => {
    ensureCoachProfile(uid).catch((reason: unknown) => { setError(errorText(reason)); });
  }, [uid]);

  const act = (work: Promise<unknown>) => {
    setError("");
    setFeedback(null);
    work.catch((reason: unknown) => { setError(errorText(reason)); });
  };

  return (
    <PageShell className="mn-library mn-friends">
      <FriendsHeader uid={uid} requestsOnly={requestsOnly} count={requests.length} />
      {error && <Notice tone="bad" role="alert" className="mb-3">{error}</Notice>}
      <div className="mn-friend-columns">
        {!requestsOnly && (
          <div>
            <FriendsList uid={uid} friends={accepted} act={act} />
            <AddFriendSection uid={uid} feedback={feedback} onResult={setFeedback} />
          </div>
        )}
        <div>
          <RequestsSection requests={requests} act={act} />
          {requests.length === 0 && (requestsOnly || friends.length === 0) && (
            <p className="mn-friend-tip">
              {requestsOnly ? "No pending friend requests." : "Share your code so another coach can add you."}
            </p>
          )}
          <InviteInbox uid={uid} layout="panel" />
        </div>
      </div>
    </PageShell>
  );
}

function FriendsHeader({ uid, requestsOnly, count }: {
  uid: string;
  requestsOnly: boolean;
  count: number;
}) {
  if (requestsOnly) {
    return (
      <LibraryHeader title="Requests">
        <Link className={hudButtonClass()} to="/friends">← Friends</Link>
      </LibraryHeader>
    );
  }
  return (
    <LibraryHeader title="Friends">
      {count > 0 && (
        <Link className={hudButtonClass("ghost", "sm")} to="?view=requests">Requests · {count}</Link>
      )}
      <FriendCodeSection uid={uid} />
    </LibraryHeader>
  );
}

function FeedbackNotice({ feedback }: { feedback: Feedback }) {
  if (!feedback) return null;
  return (
    <Notice
      tone={feedback.tone}
      role={feedback.tone === "bad" ? "alert" : "status"}
    >
      {feedback.text}
    </Notice>
  );
}

function FriendCodeSection({ uid }: { uid: string }) {
  const profile = useCoachProfiles([uid]).get(uid);
  const [status, setStatus] = useState<"idle" | "copied" | "manual">("idle");
  const code = profile ? formatFriendCode(profile.friendCode) : null;
  const copy = async () => {
    if (!code) return;
    try {
      await navigator.clipboard.writeText(code);
      setStatus("copied");
    } catch {
      setStatus("manual");
    }
  };
  return (
    <div className="mn-friend-code">
      <span className="hud-label">Your code</span>
      <strong data-testid="friend-code" data-code={profile?.friendCode}>{code ?? "…"}</strong>
      <HudButton disabled={!code} onClick={() => void copy()}>
        {status === "copied" ? "Copied" : "Copy"}
      </HudButton>
      {status === "manual" && <span role="status">Select the code to copy it manually.</span>}
    </div>
  );
}

async function addByCode(uid: string, input: string): Promise<Feedback> {
  const code = parseFriendCode(input);
  if (!code)
    return { tone: "bad", text: "A friend code is 8 letters and numbers." };
  const other = await findCoachByFriendCode(code);
  if (!other) return { tone: "bad", text: "No coach has that friend code." };
  const outcome = await requestFriend({ me: uid, other });
  const name = displayName(await getCoachProfile(other));
  return { tone: "good", text: OUTCOME_TEXT[outcome](name) };
}

function AddFriendSection({ uid, feedback, onResult }: {
  uid: string;
  feedback: Feedback;
  onResult: (feedback: Feedback) => void;
}) {
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const submit = () => {
    setBusy(true);
    addByCode(uid, input)
      .then((feedback) => {
        onResult(feedback);
        if (feedback?.tone === "good") setInput("");
      })
      .catch((reason: unknown) => {
        onResult({ tone: "bad", text: errorText(reason) });
      })
      .finally(() => {
        setBusy(false);
      });
  };
  return (
    <Panel as="section" className="mn-add-friend">
      <h2>Add a friend</h2>
      <form onSubmit={(event) => {
        event.preventDefault();
        submit();
      }}>
        <input
          value={input}
          disabled={busy}
          onChange={(event) => {
            setInput(event.target.value.toUpperCase());
            onResult(null);
          }}
          placeholder="ABCD-2345"
          maxLength={9}
          aria-label="Friend code"
          autoComplete="off"
          className="hud-field"
        />
        <HudButton type="submit" variant="primary" disabled={busy || !input.trim()}>
          Send request
        </HudButton>
      </form>
      <FeedbackNotice feedback={feedback} />
    </Panel>
  );
}

type Act = (work: Promise<unknown>) => void;

function RequestsSection({ requests, act }: { requests: FriendRow[]; act: Act }) {
  return requests.map((row) => (
    <Panel key={row.key} className="mn-friend-row">
      <div className="mn-friend-name">
        <strong>{row.name}</strong>
        <span>{row.kind === "incoming" ? "Wants to be friends" : "Request sent"}</span>
      </div>
      <HudButton onClick={() => { act(removeFriendship(row.key)); }}>
        {row.kind === "incoming" ? "Decline" : "Cancel"}
      </HudButton>
      {row.kind === "incoming" && (
        <HudButton variant="primary" onClick={() => { act(acceptFriend(row.key)); }}>
          Accept
        </HudButton>
      )}
    </Panel>
  ));
}

function FriendOptions({ row, act }: { row: FriendRow; act: Act }) {
  const [open, setOpen] = useState(false);
  const close = () => { setOpen(false); };
  return (
    <>
      <HudButton aria-label={`Options for ${row.name}`} aria-haspopup="dialog"
        onClick={() => { setOpen(true); }}>•••</HudButton>
      {open && (
        <LibraryDialog label="Friend options" onDismiss={close}>
          <h2 className="wrap-anywhere">{row.name}</h2>
          <p className="my-4">Remove this coach from your friends?</p>
          <div className="flex flex-wrap justify-between gap-3">
            <HudButton onClick={close}>Keep friend</HudButton>
            <HudButton variant="danger" onClick={() => {
              close();
              act(removeFriendship(row.key));
            }}>Remove</HudButton>
          </div>
        </LibraryDialog>
      )}
    </>
  );
}

function FriendsList({ uid, friends, act }: { uid: string; friends: FriendRow[]; act: Act }) {
  const now = useNow(30_000);
  const navigate = useNavigate();
  const invite = (row: FriendRow) => {
    act(inviteFriendToMatch({ fromUid: uid, toUid: row.uid }).then(
      (code) => navigate(`/online/lobby/${code}`)
    ));
  };
  return friends.map((row) => (
    <Panel key={row.key} className="mn-friend-row">
      <CoachAvatar name={row.name} />
      <div className="mn-friend-name">
        <strong>{row.name}</strong>
        <span>{isOnline(row.lastSeen, now) ? "Online" : "Offline"}</span>
      </div>
      <HudButton variant="primary" onClick={() => { invite(row); }}>Invite to game</HudButton>
      <FriendOptions row={row} act={act} />
    </Panel>
  ));
}

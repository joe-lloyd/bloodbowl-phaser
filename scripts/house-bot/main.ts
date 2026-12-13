import path from "node:path";
import { houseBotLogin, houseBotSettings } from "../../src/boundary/houseBotSettings";
import { ensureCoachProfile } from "../../src/firebase/coaches";
import { closeLeftoverLobby, signInHouseBot } from "../../src/firebase/houseBot";
import { HOUSE_BOT_EMAIL } from "../../src/firebase/houseBotAccount";
import { createThreadSearchCoach } from "../../src/simulation/ai/threadSearchCoach";
import { botLog, reason } from "./log";
import { sitInLobby } from "./lobbySeat";
import { playMatch, type Seating } from "./match";
import { currentSeat, type Follower, followSocial, joinNextInvite, type Seat } from "./social";

const WAIT_FOR_A_GAME_MS = 24 * 60 * 60_000;

console.log = () => undefined;
console.info = () => undefined;
console.debug = () => undefined;

const settings = houseBotSettings();
const say = botLog(settings.logs);
process.on("unhandledRejection", (error) => {
  say(`ignored a failed background write: ${reason(error)}`);
});
const { login, made } = houseBotLogin({ home: settings.home, email: HOUSE_BOT_EMAIL });
if (made) say(`made the bot's login for ${login.email}; kept in ${settings.home}`);

async function nextSeat(follower: Follower, uid: string, until: number): Promise<Seat | null> {
  const seat = await currentSeat(uid);
  if (seat) {
    say(`going back to ${seat.playing ? "match" : "lobby"} ${seat.code}`);
    return seat;
  }
  say("waiting for an invite");
  const code = await joinNextInvite(follower.social, until);
  return code ? { code, playing: false } : null;
}

async function serve(follower: Follower, seating: Omit<Seating, "code">): Promise<void> {
  const until = Date.now() + WAIT_FOR_A_GAME_MS;
  const { uid } = seating.user;
  for (let played = 0; settings.matches === 0 || played < settings.matches; ) {
    const seat = await nextSeat(follower, uid, until);
    if (!seat) {
      say("nobody invited the bot for a day; restarting");
      return;
    }
    const started = seat.playing || (await sitInLobby({ code: seat.code, uid, say })) === "started";
    if (!started) continue;
    await playMatch({ ...seating, code: seat.code });
    played++;
  }
}

async function run(): Promise<void> {
  const user = await signInHouseBot(login);
  const profile = await ensureCoachProfile(user.uid);
  say(`signed in; friend code ${profile.friendCode}`);
  const follower = followSocial({ uid: user.uid, say });
  const coach = createThreadSearchCoach(settings.threads);
  try {
    await closeLeftoverLobby(user.uid, say);
    await serve(follower, { user, coach, say, results: path.join(settings.logs, "matches.jsonl") });
  } finally {
    follower.stop();
    coach.close();
  }
}

try {
  await run();
} catch (error) {
  say(`stopped: ${reason(error)}`);
  process.exitCode = 1;
}
process.exit();

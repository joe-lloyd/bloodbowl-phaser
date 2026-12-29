// @ts-nocheck
import { test } from "@playwright/test";
import { seedAllRosters } from "../support/seedTeams";
import { clearPitch, startSetup } from "../support/setup";
import { GameApp } from "../support/pages/game";
import { Film, prepare } from "./film";

const TEAMS = {
  Orc: { names: ["Grubnash", "Ulgor", "Skarrik", "Drazgut", "Nozgrit", "Hakka", "Borzag"], name: "Ironjaw Seven", color: 0xb3231f, color2: 0xf0c24b, squad: ["Big Un Blocker", "Big Un Blocker", "Orc Blitzer", "Orc Blitzer", "Orc Thrower", "Orc Lineman", "Orc Lineman"] },
  Human: { names: ["Karl Brandt", "Otto Falk", "Lukas Weiss", "Emil Hart", "Dieter Voss", "Jonas Krug", "Big Bruno"], name: "Reikland Regulars", color: 0x1f4fc4, color2: 0xf5f5f5, squad: ["Human Blitzer", "Human Blitzer", "Human Catcher", "Human Catcher", "Human Thrower", "Human Lineman", "Ogre"] },
};
const at = (list, extra = {}) => list.flatMap((spot, playerIndex) => (spot ? [{ playerIndex, x: spot[0], y: spot[1], ...(extra[playerIndex] ?? {}) }] : []));
const scenario = (humans, orcs) => ({ id: "film", name: "film", description: "", seed: 1, setup: { team1Roster: "Human", team2Roster: "Orc", team1Placements: humans, team2Placements: orcs, activeTeam: "team1", turn: 3, phase: "PLAY", subPhase: "TURN_RECEIVING", weather: "Nice" } });
const BEFORE = scenario(
  at([[7, 5], [11, 6], [10, 2], null, [5, 4], [6, 8], null], { 4: { hasBall: true } }),
  at([[15, 4], [15, 7], [14, 9], null, [17, 5], [12, 5], null])
);
const AFTER = scenario(
  at([[12, 5], [11, 6], [10, 2], null, [5, 4], [6, 8], null], { 4: { hasBall: true } }),
  at([[15, 4], [15, 7], [14, 9], null, [17, 5], [13, 5], null], { 5: { status: "Prone" } })
);

const chapter = (name, run) =>
  test(name, async ({ page }) => {
    if (process.env["TAKE"] !== name) test.skip();
    await run(page);
  });

async function match(page, name, set) {
  await prepare(page, { scenario: set, teams: TEAMS });
  await page.goto("/sand-box?scenario=film&seed=1");
  await page.waitForFunction(() => window.__bbTestBridge && window.__filmer.scene(), null, { timeout: 60_000 });
  await page.waitForLoadState("networkidle").catch(() => undefined);
  await page.waitForTimeout(3500);
  const film = new Film(page, name, { match: true });
  await film.open();
  return film;
}

async function awake(page, name, set) {
  const film = await match(page, name, set);
  await film.tap("r3", 0.2);
  await film.tap("rb", 1.6);
  return film;
}

chapter("menus", async (page) => {
  await prepare(page);
  await seedAllRosters(page, { fullStrength: true });
  await page.goto("/");
  await page.waitForLoadState("networkidle").catch(() => undefined);
  await page.waitForTimeout(3000);
  const film = new Film(page, "menus", { match: false });
  await film.open();
  await film.roll();
  film.say("Press any button to start", "The game notices the controller and highlights a button.");
  await film.wait(1.2);
  await film.tap("a", 1.4);
  film.say("The left stick moves the highlight", "The D-pad does the same.");
  for (const way of [[1, 0], [0, 1], [1, 0], [0, -1], [-1, 0], [-1, 0]]) await film.flick(way, 0.3);
  await film.bump("pitch-sevens", "lb");
  film.say("A chooses", "B goes back.");
  await film.wait(0.4);
  await film.tap("a", 1.6);
  film.say("RB and LB step through the buttons", "RB goes forward, LB goes back.");
  await film.bump(/^Home:/);
  await film.tap("a", 1.2);
  for (let i = 0; i < 3; i++) await film.flick([0, 1], 0.22);
  await film.tap("a", 1.2);
  await film.bump(/^Away:/);
  await film.tap("a", 1.1);
  for (let i = 0; i < 2; i++) await film.flick([0, 1], 0.22);
  await film.tap("a", 1.2);
  await film.bump(/Start Game/);
  await film.wait(1.2);
  await film.cut();
});

chapter("typing", async (page) => {
  await prepare(page);
  await page.goto("/build-team/new-team");
  await page.getByTestId("roster-choice-Orc").click();
  await page.getByLabel("Go to section").selectOption("Details");
  await page.getByTestId("team-name").fill("");
  await page.waitForTimeout(2500);
  const film = new Film(page, "typing", { match: false });
  await film.open();
  await film.tap("r3", 0.2);
  await film.bump("team-name");
  await film.roll();
  film.say("A on a text field opens a keyboard", "Names, codes, chat and passwords all work.");
  await film.wait(1);
  await film.tap("a", 1);
  film.say("Pick letters with the stick and A", "Y is a space. X deletes a letter, holding X clears them all.");
  for (const letter of ["D", "a"]) { await film.walk(letter); await film.tap("a", 0.15, 6); }
  await film.tap("y", 0.3);
  for (const letter of ["B", "o", "y", "y"]) { await film.walk(letter); await film.tap("a", 0.15, 6); }
  await film.wait(0.3);
  await film.tap("x", 0.4);
  await film.walk("z");
  await film.tap("a", 0.5, 6);
  film.say("Menu means done", "");
  await film.wait(0.3);
  await film.tap("menu", 1.6);
  await film.cut();
});

chapter("setup", async (page) => {
  test.setTimeout(100 * 60_000);
  await prepare(page);
  await page.setViewportSize({ width: 1600, height: 675 });
  const app = new GameApp(page);
  await startSetup(page, app);
  await clearPitch(page);
  await page.waitForTimeout(1500);
  const film = new Film(page, "setup", { match: true });
  await film.open();
  await film.tap("r3", 0.6);
  await film.roll();
  film.say("Setting up your team", "The marker starts on your bench.");
  await film.wait(0.8);
  await film.tap("a", 1.8);
  film.say("A picks a player up", "Y carries them to your half.");
  await film.tap("a", 0.8);
  await film.tap("y", 1.2);
  film.say("The left stick chooses the square", "A puts the player down. B takes it back.");
  for (const way of [[-1, 0], [-1, 0], [0, -1]]) await film.flick(way, 0.25);
  await film.tap("a", 1.5);
  film.say("Or load a whole formation", "RB steps to the formations. A opens them and picks one.");
  await film.bump("formation-menu");
  await film.tap("a", 1.4);
  await film.flick([1, 0], 0.5);
  await film.tap("a", 2);
  film.say("Then confirm", "Press RB to reach the button.");
  await film.bump(/CONFIRM SETUP/, "rb", 14, 0.16);
  await film.wait(1);
  await film.cut();
});

chapter("pitch", async (page) => {
  const film = await match(page, "pitch", BEFORE);
  await film.tap("r3", 0.6);
  await film.roll();
  film.say("On the pitch, the camera closes in", "Every square can be picked. The yellow marker shows where you are.");
  await film.wait(0.9);
  await film.tap("a", 2.4);
  film.say("The left stick moves one square at a time", "Stop on a player to see who they are.");
  for (const way of [[1, 0], [1, 0], [0.75, 0.75], [0, 1], [-0.75, 0.75], [-1, 0], [0, -1]]) await film.flick(way, 0.28);
  await film.wait(0.6);
  film.say("RB and LB jump to your next player", "Handy when they are far apart.");
  for (const by of ["rb", "rb", "rb", "lb"]) await film.tap(by, 0.9);
  film.say("RT zooms in, LT zooms out", "");
  await film.squeeze("rt", 0.7);
  await film.wait(0.3);
  await film.squeeze("lt", 1.1);
  await film.wait(0.4);
  film.say("The right stick looks around", "");
  await film.lean("right", [0.9, 0.1], 0.8);
  await film.lean("right", [-0.8, 0.5], 0.9);
  await film.wait(0.3);
  film.say("Press the right stick to see the whole pitch", "Press it again to close in.");
  await film.tap("r3", 1.6);
  await film.tap("r3", 1.4);
  await film.cut();
});

chapter("blitz", async (page) => {
  const film = await awake(page, "blitz", BEFORE);
  await film.goTo({ x: 7, y: 5 });
  await film.wait(0.8);
  await film.dice([3, 5, 2, 3, 6, 6, 6, 6]);
  await film.roll();
  film.say("A selects a player", "Their actions open on the right.");
  await film.wait(0.7);
  await film.tap("a", 1.2);
  film.say("RB and LB step through the actions", "Move, Block, Blitz, Stab and the rest. A chooses one.");
  await film.bump("action-blitz", "rb", 14, 0.45);
  await film.wait(0.5);
  await film.tap("a", 1);
  film.say("Move the marker to the target", "A plans the whole action and shows every roll. A again starts it.");
  await film.goTo({ x: 12, y: 5 }, 0.16);
  await film.wait(0.5);
  await film.tap("a", 2);
  await film.tap("a", 0.6);
  await film.seen("block-die-1", 15);
  film.say("Choose a die with RB and LB", "Y looks at the pitch first. B comes back.");
  await film.wait(0.7);
  await film.tap("y", 1.5);
  await film.tap("b", 0.7);
  await film.bump("block-die-1");
  await film.wait(0.6);
  await film.tap("a", 0.4);
  await film.seen("push-choice-prompt", 12);
  film.say("Pick the push square with the stick", "A confirms it.");
  await film.wait(0.7);
  const push = await page.evaluate(() => __bbTestBridge.pitchHighlights());
  film.note(`push squares ${JSON.stringify(push)}`);
  const to = push.find((s) => s.x === 13 && s.y === 5) ?? push[0];
  if (to) await film.goTo(to, 0.25);
  await film.wait(0.5);
  await film.tap("a", 0.4);
  await film.seen("follow-up-dialog", 12);
  film.say("Follow up?", "A says yes, B says no.");
  await film.wait(0.9);
  await film.tap("a", 5.5);
  await film.cut();
});

chapter("pass", async (page) => {
  const film = await awake(page, "pass", AFTER);
  await film.goTo({ x: 5, y: 4 });
  await film.wait(0.8);
  await film.dice([6, 6, 6, 6, 6, 6]);
  await film.roll();
  film.say("Passing works the same way", "Select the thrower, step to Pass, then pick the catcher.");
  await film.wait(0.6);
  await film.tap("a", 1);
  await film.bump("action-pass", "rb", 14, 0.35);
  await film.wait(0.4);
  await film.tap("a", 0.9);
  await film.goTo({ x: 10, y: 2 }, 0.18);
  await film.wait(0.5);
  await film.tap("a", 2.2);
  film.say("A again throws the ball", "");
  await film.tap("a", 7);
  await film.cut();
});

chapter("sidelines", async (page) => {
  const film = await awake(page, "sidelines", AFTER);
  await film.wait(0.6);
  await film.roll();
  film.say("Y goes to your sideline", "RB and LB check each player and your staff.");
  await film.wait(0.7);
  await film.tap("y", 1.7);
  for (let i = 0; i < 3; i++) await film.tap("rb", 1);
  film.say("Y again goes to theirs", "");
  await film.tap("y", 1.7);
  for (let i = 0; i < 2; i++) await film.tap("rb", 1);
  film.say("And Y once more returns to the pitch", "");
  await film.tap("y", 1.8);
  await film.cut();
});

chapter("end", async (page) => {
  const film = await awake(page, "end", AFTER);
  await film.wait(0.6);
  await film.roll();
  film.say("Menu opens the match options", "Save, sound, and the list of buttons.");
  await film.wait(0.7);
  await film.tap("menu", 1.4);
  for (let i = 0; i < 4; i++) await film.flick([0, 1], 0.35);
  await film.wait(0.6);
  film.say("B closes any menu", "");
  await film.tap("b", 1.1);
  film.say("Hold X to end your turn", "A short press does nothing, so you cannot end it by mistake.");
  await film.tap("x", 0.9);
  await film.hold("x", 0.95, 3.6);
  await film.cut();
});

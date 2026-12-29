import {
  type BrowserContext,
  expect,
  type Locator,
  type Page,
  test,
} from "../support/padTest";
import {
  createComputerTeamFromTemplate,
  getComputerTeamTemplates,
} from "../../src/competition/computerTeamTemplates";
import { dehydrateTeam } from "../../src/data/persistence/teamPersistence";
import { OnlinePage } from "../support/pages/online";

test.describe.configure({ mode: "serial", timeout: 240_000 });

function libraryOf(...picks: [index: number, name: string][]): { ids: string[]; stored: string } {
  const teams = picks.map(([index, name]) => {
    const template = getComputerTeamTemplates()[index];
    if (!template) throw new Error("no computer templates");
    const team = createComputerTeamFromTemplate(template.id);
    delete team.computerCoached;
    delete team.computerTemplateId;
    team.name = name;
    return team;
  });
  return { ids: teams.map((team) => team.id), stored: JSON.stringify(teams.map((team) => dehydrateTeam(team))) };
}

function coachTeam(index: number, name: string): { id: string; stored: string } {
  const { ids, stored } = libraryOf([index, name]);
  return { id: ids[0] ?? "", stored };
}

async function recordByHand(game: Locator): Promise<void> {
  const record = game.getByRole("button", { name: "Record result" });
  await record.click();
  const scores = game.getByRole("spinbutton");
  await scores.nth(0).fill("1");
  await scores.nth(1).fill("0");
  await record.click();
}

async function coach(context: BrowserContext, teams: string): Promise<Page> {
  await context.addInitScript((stored) => {
    localStorage.setItem("bloodbowl_teams", stored);
  }, teams);
  const page = await context.newPage();
  await page.goto("/");
  const online = new OnlinePage(page);
  await online.signIn();
  await online.uploadLocalTeams();
  return page;
}

const shot = (page: Page, name: string) =>
  page.screenshot({ path: test.info().outputPath(`${name}.png`), fullPage: true });

async function playUntilTheyMeet(organizer: Page, { alpha, bravo }: { alpha: string; bravo: string }) {
  for (let round = 1; round <= 3; round++) {
    await expect(organizer.getByTestId("round-status")).toContainText(`Round ${String(round)} is open`, { timeout: 60_000 });
    const games = organizer.getByTestId("next-round-fixture");
    if ((await games.filter({ hasText: alpha }).filter({ hasText: bravo }).count()) > 0) {
      await expect(games.filter({ hasNotText: alpha }).filter({ hasNotText: bravo })).toContainText("Simulated", { timeout: 60_000 });
      return;
    }
    await recordByHand(games.filter({ hasText: alpha }));
    await expect(games.filter({ hasText: alpha })).toContainText("Result entered by hand");
    await recordByHand(games.filter({ hasText: bravo }));
  }
}

test("coaches sign up to an online league, computer teams fill it, and a fixture is hosted for the opponent @online", async ({
  browser,
}) => {
  const stamp = String(Date.now()).slice(-6);
  const [alpha, bravo, league] = [`Alpha ${stamp}`, `Bravo ${stamp}`, `Spike Cup ${stamp}`];
  const organizerContext = await browser.newContext();
  const coachContext = await browser.newContext();
  try {
    const alphaTeam = coachTeam(0, alpha);
    const bravoTeam = coachTeam(3, bravo);
    const organizer = await coach(organizerContext, alphaTeam.stored);
    const rival = await coach(coachContext, bravoTeam.stored);

    await organizer.getByRole("link", { name: "Competitions" }).click();
    await organizer.getByRole("link", { name: "New league" }).click();
    await organizer.getByRole("textbox", { name: "Name", exact: true }).fill(league);
    await organizer.getByRole("radio", { name: /Online sign-ups/ }).click();
    await organizer.getByRole("combobox", { name: "Places", exact: true }).selectOption("4");
    await organizer.getByRole("radio", { name: /Your teams/ }).click();
    await organizer.getByRole("radio", { name: /Online sign-ups/ }).click();
    await expect(organizer.getByRole("textbox", { name: "Name", exact: true })).toHaveValue(league);
    await expect(organizer.getByRole("combobox", { name: "Places", exact: true })).toHaveValue("4");
    await organizer.getByRole("button", { name: /Next · Rules/ }).click();
    await organizer.getByRole("button", { name: /Next · Entrants/ }).click();
    await organizer.getByRole("combobox", { name: "Your team", exact: true }).selectOption(alphaTeam.id);
    await organizer.getByRole("button", { name: /Next · Review/ }).click();
    await expect(organizer.getByRole("tabpanel")).toContainText(alpha);
    await shot(organizer, "organizer-builder");
    await organizer.getByRole("button", { name: "Open sign-ups" }).click();
    await expect(organizer.getByText("1 of 4 places taken")).toBeVisible({ timeout: 30_000 });

    await rival.getByRole("link", { name: "Competitions" }).click();
    await rival.getByTestId("open-competition").filter({ hasText: league }).click();
    await rival.getByLabel("Team to enter").selectOption(bravoTeam.id);
    await rival.getByRole("button", { name: "Enter team" }).click();
    await expect(rival.getByText("2 of 4 places taken")).toBeVisible();
    await expect(organizer.getByText("2 of 4 places taken")).toBeVisible();
    await shot(organizer, "organizer-signups");

    await organizer.getByRole("button", { name: "Start league" }).click();
    await organizer.getByRole("dialog").getByRole("button", { name: "Start now" }).click();
    await expect(organizer.getByTestId("round-status")).toContainText("Round 1 is open until", { timeout: 30_000 });
    await expect(rival.getByTestId("round-status")).toContainText("Round 1 is open until", { timeout: 30_000 });
    await shot(organizer, "organizer-round-one");

    await organizer.getByRole("tab", { name: "Rounds" }).click();
    await rival.getByRole("tab", { name: "Rounds" }).click();
    await playUntilTheyMeet(organizer, { alpha, bravo });
    await shot(organizer, "organizer-open-round");
    await shot(rival, "rival-open-round");

    const fixture = organizer.getByTestId("next-round-fixture").filter({ hasText: alpha }).filter({ hasText: bravo });
    await fixture.getByRole("button", { name: "Host online" }).click();
    const lobbyCode = organizer.getByTestId("lobby-code");
    await expect(lobbyCode).toHaveAttribute("data-code", /^[A-Z0-9]{6}$/, { timeout: 30_000 });
    const code = (await lobbyCode.getAttribute("data-code")) ?? "";

    await rival.getByTestId("next-round-fixture").filter({ hasText: alpha }).getByRole("button", { name: "Join match" }).click();
    await expect(rival.getByTestId("lobby-code")).toHaveAttribute("data-code", code, { timeout: 30_000 });
    await expect(rival.getByText(`Guest · ${bravo}`)).toBeVisible();
    await expect(rival.getByText("Locked for this fixture")).toBeVisible();
    await expect(organizer.getByText(`Host · ${alpha}`)).toBeVisible();
    await expect(organizer.getByText("Locked for this fixture")).toBeVisible();
    await shot(rival, "rival-fixture-lobby");
  } finally {
    await organizerContext.close();
    await coachContext.close();
  }
});

async function enterTeam(page: Page, teamId: string, taken: string): Promise<void> {
  await page.getByLabel("Team to enter").selectOption(teamId);
  await page.getByRole("button", { name: "Enter team" }).click();
  await expect(page.getByText(taken)).toBeVisible({ timeout: 30_000 });
}

test("two coaches each enter two teams in an online tournament, and it starts with no computer teams @online", async ({
  browser,
}) => {
  const joeContext = await browser.newContext();
  const dadContext = await browser.newContext();
  const stamp = String(Date.now()).slice(-6);
  const cup = `Family Cup ${stamp}`;
  const names = [`Joe One ${stamp}`, `Joe Two ${stamp}`, `Dad One ${stamp}`, `Dad Two ${stamp}`];
  try {
    const joeTeams = libraryOf([0, names[0] ?? ""], [1, names[1] ?? ""]);
    const dadTeams = libraryOf([2, names[2] ?? ""], [3, names[3] ?? ""]);
    const joe = await coach(joeContext, joeTeams.stored);
    const dad = await coach(dadContext, dadTeams.stored);

    await joe.goto("/tournaments/new");
    await joe.getByRole("textbox", { name: "Name", exact: true }).fill(cup);
    await joe.getByRole("radio", { name: /Online sign-ups/ }).click();
    await joe.getByRole("combobox", { name: "Places", exact: true }).selectOption("4");
    await joe.getByRole("button", { name: /Next · Rules/ }).click();
    await joe.getByRole("button", { name: /Next · Entrants/ }).click();
    await joe.getByRole("combobox", { name: "Your team", exact: true }).selectOption(joeTeams.ids[0] ?? "");
    await joe.getByRole("button", { name: /Next · Review/ }).click();
    await joe.getByRole("button", { name: "Open sign-ups" }).click();
    await expect(joe.getByText("1 of 4 places taken")).toBeVisible({ timeout: 30_000 });
    await enterTeam(joe, joeTeams.ids[1] ?? "", "2 of 4 places taken");

    await dad.getByRole("link", { name: "Competitions" }).click();
    await dad.getByTestId("open-competition").filter({ hasText: cup }).click();
    await enterTeam(dad, dadTeams.ids[0] ?? "", "3 of 4 places taken");
    await expect(dad.getByRole("heading", { name: "Another team" })).toBeVisible();
    await enterTeam(dad, dadTeams.ids[1] ?? "", "4 of 4 places taken");
    await dad.getByTestId("signup").filter({ hasText: names[3] ?? "" }).getByRole("button", { name: "Leave" }).click();
    await expect(dad.getByText("3 of 4 places taken")).toBeVisible({ timeout: 30_000 });
    await expect(dad.getByTestId("signup").filter({ hasText: names[2] ?? "" })).toBeVisible();
    await enterTeam(dad, dadTeams.ids[1] ?? "", "4 of 4 places taken");
    await shot(dad, "dad-two-teams-entered");

    await expect(joe.getByText("4 of 4 places taken")).toBeVisible({ timeout: 30_000 });
    await expect(joe.getByText("Every place is taken.")).toBeVisible();
    await joe.getByRole("button", { name: "Start tournament" }).click();
    await joe.getByRole("dialog").getByRole("button", { name: "Start now" }).click();
    await expect(joe.getByRole("heading", { name: "Semi-finals" })).toBeVisible({ timeout: 30_000 });
    for (const name of names) await expect(joe.getByRole("article").filter({ hasText: name })).not.toHaveCount(0);
    await expect(dad.getByRole("heading", { name: "Semi-finals" })).toBeVisible({ timeout: 30_000 });
    await shot(joe, "joe-bracket-of-four-coached-teams");
  } finally {
    await joeContext.close();
    await dadContext.close();
  }
});

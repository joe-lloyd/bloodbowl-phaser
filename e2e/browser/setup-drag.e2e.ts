import { fixtureValue } from "../../src/testing/fixtureValue";
import { test, expect, type Page } from "../support/padTest";
import { GameApp } from "../support/pages/game";
import { nextFrame } from "../support/frame";
import { clearPitch, placedAt, startSetup, UNDERWORLD } from "../support/setup";

interface Square {
  x: number;
  y: number;
}

const TROLL = 3;
const DUGOUT_TROLL = { x: 9, y: -2 };
const DROP = { x: 1, y: 5 };

test("Set up a team: a coach drags a player from the dugout onto the pitch", async ({
  page,
}) => {
  test.setTimeout(240_000);
  await page.setViewportSize({ width: 1280, height: 720 });
  const app = new GameApp(page);
  await startSetup(page, app);
  const teamList = await app.bridge.teams();
  const team = fixtureValue(teamList.find((t) => t.name === UNDERWORLD));
  const troll = fixtureValue(team.players[TROLL]).id;

  await clearPitch(page);
  await dragSquare(page, app, { from: DUGOUT_TROLL, to: DROP });

  await expect.poll(() => placedAt(app, team.id, troll)).toEqual(DROP);
  await expect(page.getByTestId("setup-checklist")).toContainText("Players placed 1/7");
});

async function dragSquare(page: Page, app: GameApp, { from, to }: { from: Square; to: Square }) {
  const start = await app.pitch.viewportPoint(from);
  const end = await app.pitch.viewportPoint(to);
  await page.mouse.move(start.x, start.y);
  await nextFrame(page);
  await page.mouse.down();
  await page.mouse.move(end.x, end.y, { steps: 8 });
  await nextFrame(page);
  await page.mouse.up();
}

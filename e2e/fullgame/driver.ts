import { pickFormation } from "../support/setup";
import { fixtureValue } from "../../src/testing/fixtureValue";
import { type Page, type Locator } from "@playwright/test";
import { GameApp } from "../support/pages/game";

interface Square {
  x: number;
  y: number;
}

export interface Recorder {
  log(line: string): void;
  shot(page: Page, name: string): Promise<unknown>;
}

export async function visible(l: Locator): Promise<boolean> {
  return l
    .first()
    .isVisible()
    .catch(() => false);
}

export async function buildTeam(
  page: Page,
  name: string,
  roster: string,
  hires: string[],
  rec: Recorder,
  mode = /Sevens Skill Selection/
) {
  await page.goto("/build-team/new-team");
  await page.getByTestId(`roster-choice-${roster}`).click();
  await page.getByLabel("Go to section").selectOption("Details");
  await page.getByTestId("team-name").fill(name);
  await page.getByTestId("team-coach").fill(`${name} coach`);
  await page.getByRole("button", { name: mode }).click();
  await page.getByLabel("Go to section").selectOption("Hire");
  for (const pos of hires) {
    await page
      .getByRole("row")
      .filter({ hasText: pos })
      .getByRole("button", { name: "HIRE" })
      .click();
    await page.waitForTimeout(150);
  }
  await page.getByLabel("Go to section").selectOption("Players");
  await page.getByTestId("roster-row-1").getByTestId("player-menu").click();
  await page.getByTestId("choose-veteran").click();
  await page.getByLabel("Go to section").selectOption("Staff");
  const reroll = page.getByLabel("Add one Re-Rolls");
  while (await reroll.isEnabled()) await reroll.click();
  await page.mouse.wheel(0, 3000);
  await page.waitForTimeout(800);
  await rec.shot(page, `team-${roster}`);
  await page.getByRole("button", { name: "Save team", exact: true }).click();
  await page.waitForURL(/\/build-team$/);
}

export interface Next {
  over: boolean;
  phase?: string;
  subPhase?: string | null;
  pending?: { type: string } | null;
  teamId?: string;
  team1Id?: string;
  candidate?: {
    kind: string;
    label: string;
    commands: Record<string, unknown>[];
  } | null;
}

export const brainNext = (page: Page): Promise<Next> =>
  page.evaluate(async (BRAIN) => {
    const m = await import(BRAIN);
    return m.next();
  }, BRAIN);

export const brainCall = (page: Page, fn: string, arg?: string) =>
  page.evaluate(
    async ([f, a, BRAIN]) => {
      const m = await import(BRAIN);
      return m[f](a);
    },
    [fn, arg, BRAIN] as const
  );

const BRAIN = "/e2e/fullgame/brain.ts";
const BLOCK_RANK = ["pow", "pow-dodge", "push", "both-down", "skull"];
let turnShots = 0;

export async function clickIf(page: Page, name: RegExp): Promise<boolean> {
  const b = page.getByRole("button", { name });
  if (await visible(b)) {
    await b.first().click();
    return true;
  }
  return false;
}

export async function riskyMoveConfirm(
  page: Page,
  rec: Recorder
): Promise<boolean> {
  const b = page.getByRole("button", {
    name: /^(Dodge!|Rush!|Rush & Dodge!|Pick up!|Climb Safely)/,
  });
  if (!(await visible(b))) return false;
  rec.log(`  confirmed ${await b.first().innerText()}`);
  await b.first().click();
  await page.waitForTimeout(400);
  return true;
}

export async function visibleButtons(page: Page): Promise<string[]> {
  return page.evaluate(() =>
    [...document.querySelectorAll("button")]
      .filter((b) => (b).offsetParent !== null)
      .map((b) =>
        (b.textContent ?? "").trim().replaceAll(/\s+/g, " ").slice(0, 40)
      )
  );
}

export async function answerDialog(
  page: Page,
  app: GameApp,
  i: number,
  rec: Recorder
): Promise<boolean> {
  const { log } = rec;
  const blockDialog = app.hud.blockDiceDialog();
  if (await visible(blockDialog)) {
    const roll = page.getByTestId("block-roll-dice");
    if (await visible(roll)) {
      await roll.click();
      await page.waitForTimeout(900);
      return true;
    }
    const faces = await blockDialog
      .locator("[data-block-result]")
      .evaluateAll((els) =>
        els.map((e) => e.getAttribute("data-block-result") ?? "")
      );
    const best = Math.min(
      ...faces.map((f) => BLOCK_RANK.indexOf(f)).filter((r) => r >= 0)
    );
    for (const rr of [
      "block-veteran-reroll",
      "block-brawler-reroll",
      "block-team-reroll",
    ]) {
      const b = page.getByTestId(rr);
      if (best >= 3 && (await visible(b)) && (await b.isEnabled())) {
        log(`${String(i)} block dice ${faces.join(",")} -> ${rr}`);
        await b.click();
        await page.waitForTimeout(900);
        break;
      }
    }
    const after = await blockDialog
      .locator("[data-block-result]")
      .evaluateAll((els) =>
        els.map((e) => e.getAttribute("data-block-result") ?? "")
      );
    if (after.length === 0) return true;
    const ranks = after.map((f) => BLOCK_RANK.indexOf(f));
    const pick = ranks.indexOf(Math.min(...ranks.filter((r) => r >= 0)));
    log(
      `${String(i)} block dice ${after.join(",")} pick ${String(after[pick])}`
    );
    await app.hud.chooseBlockDie(Math.max(0, pick)).catch(() => {});
    await page.waitForTimeout(600);
    return true;
  }
  const keep = page.getByRole("button", { name: "Keep it for later", exact: true });
  if (await visible(keep)) {
    await keep.click().catch(() => {});
    log(`${String(i)} kept the potion`);
    await page.waitForTimeout(600);
    return true;
  }
  if (await visible(app.hud.followUpDialog())) {
    await app.hud.answerFollowUp(true).catch(() => {});
    log(`${String(i)} follow up`);
    return true;
  }
  if (await visible(app.hud.rerollDialog())) {
    const order = [
      "reroll-use-veteran",
      "reroll-use-skill",
      "reroll-use-team",
      "reroll-decline",
    ];
    for (const id of order) {
      const b = page.getByTestId(id);
      if ((await visible(b)) && (await b.isEnabled())) {
        log(`${String(i)} reroll dialog -> ${id}`);
        await b.click();
        break;
      }
    }
    return true;
  }
  if (await visible(app.hud.reactionDialog())) {
    await app.hud.answerReaction(true).catch(() => {});
    log(`${String(i)} reaction yes`);
    return true;
  }
  return false;
}

export async function perform(
  page: Page,
  app: GameApp,
  commands: Record<string, unknown>[],
  next: Next,
  rec: Recorder
) {
  for (const command of commands) {
    if (await performCommand({ page, app, next, rec }, command)) return;
    await page.waitForTimeout(150);
  }
}

interface Step {
  page: Page;
  app: GameApp;
  next: Next;
  rec: Recorder;
}

async function performCommand(
  { page, app, next, rec }: Step,
  command: Record<string, unknown>
): Promise<boolean> {
  const { log, shot } = rec;
  const t = command["type"] as string;
  switch (t) {
    case "coin-flip":
      await clickIf(page, /^ROLL WEATHER$/);
      await clickIf(page, /^ON TO THE COIN TOSS$/);
      await clickIf(page, /^FLIP COIN$/);
      return false;
    case "choose-kick-or-receive":
    case "kick-or-receive":
      await clickIf(page, /^RECEIVE$/);
      return false;
    case "apply-formation":
    case "place-player":
    case "auto-setup":
    case "confirm-setup":
    case "setup":
      await pickFormation(page, /balanced/i);
      await page.waitForTimeout(600);
      await clickIf(page, /CONFIRM SETUP/);
      await page.waitForTimeout(1200);
      return true;
    case "kick-ball":
      await app.pitch.clickPlayer(command["playerId"] as string);
      await page.waitForTimeout(300);
      await app.pitch.clickSquare({
        x: command["x"] as number,
        y: command["y"] as number,
      });
      await page.waitForTimeout(300);
      await clickIf(page, /KICK|CONFIRM/i);
      await app.rollKickoff();
      await brainCall(page, "noteKicker", next.teamId);
      await page.waitForTimeout(2500);
      return false;
    case "declare-action":
      await app.hud.declareAction(
        command["playerId"] as string,
        command["action"] as string
      );
      return false;
    case "move": {
      const to = fixtureValue((command["path"] as Square[]).at(-1));
      const trail: string[] = [];
      const look = async (when: string) => {
        const seen = await page.evaluate(() => {
          const scene = (globalThis as any).game?.scene.getScene("GameScene");
          const c = scene?.gameplayController;
          const mark = scene?.children.list.find((o: any) => o.name === "pad_marker");
          const at = mark?.visible ? scene.pitch.worldToGrid(mark.x, mark.y) : null;
          return { busy: c?.isBusy, rolling: c?.rollingActivation?.(), way: c?.waypoints?.length, mode: c?.currentActionMode, step: c?.currentStepId, sel: c?.selectedPlayerId, at, paused: scene?.sys.isPaused(), focus: document.querySelector("[data-pad-focus]")?.textContent?.slice(0, 30) ?? null };
        });
        trail.push(`${when} ${JSON.stringify(seen)}`);
      };
      await look("before");
      await app.pitch.clickSquare(to);
      await look("first");
      await page.waitForTimeout(150);
      await app.pitch.clickSquare(to);
      await look("second");
      const mover = async () => {
        const snapshot = await app.bridge.snapshot();
        return snapshot.teams
          .flatMap((t) => t.players)
          .find((p) => p.id === command["playerId"]);
      };
      const until = Date.now() + 30_000;
      let m: Awaited<ReturnType<typeof mover>>;
      while (Date.now() < until) {
        if (await riskyMoveConfirm(page, rec)) continue;
        if (await answerDialog(page, app, -1, rec)) continue;
        await page.waitForTimeout(300);
        m = await mover();
        const there = m?.position?.x === to.x && m?.position?.y === to.y;
        const stopped = m?.status !== "Active" || !m?.position;
        if (there || stopped) break;
      }

      await page.waitForTimeout(900);
      m = await mover();
      if (m?.status === "Active" && m.position && (m.position.x !== to.x || m.position.y !== to.y)) {
        await look("later");
        log(`  TRAIL ${trail.join("\n    ")}`);
        await rec.shot(page, `short-${String(Date.now() % 100000)}`);
        if (await page.getByTestId("action-plan-go").isVisible()) log("  the plan waits for Go");
      }
      if (m?.position?.x !== to.x || m?.position?.y !== to.y)
        log(
          `  MOVE STOPPED SHORT: wanted ${String(to.x)},${String(to.y)} got ${JSON.stringify(m?.position)} status=${String(m?.status)}`
        );
      return false;
    }
    case "jump":
      await app.hud.selectActionStep("jump");
      for (let click = 0; click < 2; click++)
        await app.pitch.clickSquare({
          x: command["x"] as number,
          y: command["y"] as number,
        });
      return false;
    case "stand-up":
      await app.hud.standUp(command["playerId"] as string);
      return false;
    case "block":
      await app.pitch.clickPlayer(command["defenderId"] as string);
      await page.waitForTimeout(500);
      return false;
    case "pass":
    case "handoff":
    case "foul":
      if (
        t === "pass" &&
        (await visible(page.getByTestId("action-step-pass")))
      )
        await app.hud.selectActionStep("pass").catch(() => {});
      await app.pitch.clickSquare({
        x: command["x"] as number,
        y: command["y"] as number,
      });
      await page.waitForTimeout(900);
      return false;
    case "end-activation": {
      const b = page.getByRole("button", { name: "End Activation" });
      if (await visible(b)) await b.click();
      else {
        const snapshot = await app.bridge.snapshot();
        const active: {
          id?: string;
          playerId?: string;
        } | null = snapshot.activePlayer;
        const id = active?.playerId ?? active?.id;
        if (id) await app.pitch.clickPlayer(id);
        await page.waitForTimeout(300);
        if (await visible(b)) await b.click();
        else
          log(
            `  end-activation not offered; buttons=${JSON.stringify(await visibleButtons(page))}`
          );
      }
      return false;
    }
    case "end-turn": {
      await shot(page, `turn-${String(++turnShots).padStart(2, "0")}`);
      const eventsBefore = await app.bridge.events();
      const before = eventsBefore.length;

      await page.waitForTimeout(700);
      const phase = await app.bridge.phase();
      if (phase.activeTeamId !== next.teamId) {
        log("   turn already ended by itself");
        return false;
      }
      await app.hud.endTurn().click();
      await page.waitForTimeout(1200);
      if (process.env["DEBUG_COACH"]) {
        const events = await app.bridge.events(before);
        log(
          `   end-turn events: ${events
            .map((e) => e.name)
            .join(", ")
            .slice(0, 1500)}`
        );
      }
      return false;
    }
    case "choose-push-direction":
    case "touchback":
      await (t === "touchback"
        ? app.pitch.clickPlayer(command["playerId"] as string)
        : app.pitch.clickSquare({
            x: command["x"] as number,
            y: command["y"] as number,
          }));
      return false;
    case "kickoff-confirm":
      if (!(await clickIf(page, /CONFIRM|DONE|CHARGE!|CONTINUE/i)))
        await clickIf(page, /SKIP/i);
      return false;
    case "kickoff-skip":
      if (!(await clickIf(page, /SKIP/i)))
        await clickIf(page, /CONFIRM|DONE|CHARGE!|CONTINUE/i);
      return false;
    default:
      log(
        `  no UI mapping for ${t}: buttons=${JSON.stringify(await visibleButtons(page))}`
      );
      await shot(page, `unmapped-${t}`);

      await clickIf(page, /^(YES|USE|CONFIRM|OK|CONTINUE)/i);
      return false;
  }
}

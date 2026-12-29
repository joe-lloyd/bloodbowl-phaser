// @ts-nocheck
import { test } from "@playwright/test";
import { seedAllRosters } from "../support/seedTeams";
import { dehydrateTeam } from "../../src/data/persistence/teamPersistence";
import { foundClub } from "../../src/game/rules/club";
import { hirePlayer } from "../../src/game/rules/teamPricing";
import { getRosterByRosterName } from "../../src/data/RosterTemplates";
import { chooseFirstLinemanAsVeteran } from "../../src/game/rules/veteran";
import { RosterName } from "../../src/types/Team";

const audit = (page) => page.evaluate(async () => {
  const { controlsIn, neighbour, isEnabled } = await import("/src/ui/pad/controls.ts");
  const { typedField, nameOf } = await import("/src/ui/pad/fields.ts");
  const all = controlsIn(document);
  const known = new Set(all);
  const label = (el) => `${el.tagName.toLowerCase()}.${String(el.className).split(" ").slice(0, 3).join(".")} "${(el.ariaLabel ?? el.textContent ?? "").trim().replace(/\\s+/g, " ").slice(0, 60)}"`;
  const missed = [];
  for (const el of document.querySelectorAll("body *")) {
    if (el.getClientRects().length === 0 || known.has(el)) continue;
    const special = el.matches("input, textarea, select, [contenteditable=true], video[controls], audio[controls], iframe, a[href], [tabindex='0'], [draggable=true]");
    const pointer = getComputedStyle(el).cursor === "pointer" && getComputedStyle(el.parentElement ?? el).cursor !== "pointer";
    if (!special && !pointer) continue;
    const covered = all.some((c) => c.contains(el) || el.contains(c)) || (el.tagName === "LABEL" && el.control && known.has(el.control));
    if (!covered || (special && !el.matches("[tabindex='0']"))) missed.push(label(el));
  }
  const open = all.filter(isEnabled);
  const main = open.find((c) => c.closest("[data-pad-main]")) ?? open[0];
  const seen = new Set(main ? [main] : []);
  const queue = main ? [main] : [];
  while (queue.length) {
    const at = queue.pop();
    for (const heading of [{ x: 1, y: 0 }, { x: -1, y: 0 }, { x: 0, y: 1 }, { x: 0, y: -1 }]) {
      const next = neighbour(at, all, heading);
      if (next && !seen.has(next)) { seen.add(next); queue.push(next); }
    }
  }
  const nameless = all.flatMap((c) => { const f = c instanceof HTMLSelectElement ? c : typedField(c); return f && nameOf(f) === "" ? [c.outerHTML.slice(0, 160)] : []; });
  return { controls: all.length, missed: [...new Set(missed)], stickCannotReach: open.filter((c) => !seen.has(c)).map(label).slice(0, 12), nameless };
});

test("audit every page", async ({ page }) => {
  test.setTimeout(40 * 60_000);
  await seedAllRosters(page, { fullStrength: true });
  const club = foundClub("Altdorf Anvils", RosterName.HUMAN);
  const lineman = getRosterByRosterName(RosterName.HUMAN).playerTemplates.find((t) => t.positionName === "Human Lineman");
  for (let i = 0; i < 8; i++) hirePlayer(club, lineman);
  chooseFirstLinemanAsVeteran(club);
  const ids = await page.evaluate((c) => {
    const teams = JSON.parse(localStorage.getItem("bloodbowl_teams"));
    teams.push(c);
    localStorage.setItem("bloodbowl_teams", JSON.stringify(teams));
    return { team: teams[0].id, player: teams[0].players[0]?.id };
  }, dehydrateTeam(club));
  const routes = ["/", "/build-team", "/build-team?tab=computer", "/build-team/new-team", "/build-team/new-team#additional", "/build-team/new-team#secret",
    `/build-team/${ids.team}`, `/build-team/${ids.team}/player/${ids.player}`, "/clubs", "/clubs/new", `/clubs/${club.id}`, `/clubs/${club.id}/season`,
    "/leagues", "/leagues/new", "/tournaments", "/tournaments/new", "/competitions", "/competitions/finished", "/select-team", "/select-team?gameType=beach-bowl",
    "/deathbowl", "/career", "/music", "/sound-test", "/coach", "/friends", "/online/host", "/online/join"];
  const out = [];
  const record = async (name) => out.push([name, await audit(page).catch((e) => String(e).slice(0, 300))]);
  for (const route of routes) {
    await page.goto(route);
    await page.waitForTimeout(2500);
    await record(route);
    const openers = page.locator("[aria-haspopup]:visible, details:visible > summary");
    const count = Math.min(6, await openers.count());
    for (let i = 0; i < count; i++) {
      await openers.nth(i).click({ timeout: 1500 }).catch(() => {});
      await page.waitForTimeout(500);
      await record(`${route} > opener ${i}`);
      await page.keyboard.press("Escape");
      await page.waitForTimeout(300);
    }
  }
  for (const [name, r] of out) {
    if (typeof r === "string") { console.log(`AUDIT ${name} FAILED ${r}`); continue; }
    if (r.missed.length + r.nameless.length + r.stickCannotReach.length === 0) { console.log(`AUDIT ${name} ok ${r.controls}`); continue; }
    console.log(`AUDIT ${name} controls=${r.controls}`);
    for (const m of r.missed) console.log(`   MISSED ${m}`);
    for (const m of r.nameless) console.log(`   NAMELESS ${m}`);
    for (const m of r.stickCannotReach) console.log(`   STICK ${m}`);
  }
});

// @ts-nocheck
import { PitchPage } from "../support/pages/pitch";
import { Pad } from "../support/pad";
import { PITCH_SCENE } from "../support/pitchScene";

const HEADINGS = {
  "1,-1": ["right"], "-1,1": ["left"], "1,1": ["down"], "-1,-1": ["up"],
  "1,0": ["down", "right"], "-1,0": ["up", "left"], "0,1": ["down", "left"], "0,-1": ["up", "right"],
};

export async function handsOnPad(page, log) {
  const pad = await Pad.plugIn(page);
  const holes = new Map();
  const hole = (kind, what) => {
    const key = `${kind}: ${what}`;
    holes.set(key, (holes.get(key) ?? 0) + 1);
    if (holes.get(key) === 1) log(`HOLE ${key}`);
  };
  const awake = () => page.evaluate(() => document.documentElement.dataset.input === "pad");
  const wake = async () => {
    if (await awake()) return;
    await pad.wake().catch((e) => log(`wake failed ${String(e).slice(0, 200)}`));
  };
  const nameOf = (locator) =>
    locator.first().evaluate((el) => `${el.tagName.toLowerCase()} ${el.dataset.testid ?? ""} "${(el.ariaLabel ?? el.textContent ?? "").trim().replace(/\s+/g, " ").slice(0, 60)}"`).catch(() => "gone");
  const proto = Object.getPrototypeOf(page.locator("html"));
  const plain = { click: proto.click, press: proto.press, focus: proto.focus, fill: proto.fill, selectOption: proto.selectOption, check: proto.check };

  const onIt = (locator) =>
    locator.first().evaluate((el) => {
      const focus = document.querySelector("[data-pad-focus]");
      return !!focus && (focus === el || el.contains(focus) || focus.contains(el));
    }).catch(() => "gone");

  const seek = async (locator, presses) => {
    let last = "";
    for (let i = 0; i < presses; i++) {
      const on = await onIt(locator);
      if (on) return on;
      await pad.press("rb");
      last = String(on);
    }
    return false;
  };

  let roaming = false;
  const leaveView = async () => {
    if (!roaming) return;
    roaming = false;
    await pad.press("view");
  };
  const reach = async (locator) => {
    await wake();
    let on = await seek(locator, 45);
    if (on) return on;
    await pad.press("view");
    roaming = true;
    on = await seek(locator, 110);
    if (on === true) hole("NEEDS VIEW", await nameOf(locator));
    if (!on) await leaveView();
    return on;
  };

  proto.click = async function (options) {
    if (options?.position || options?.plain) return plain.click.call(this, options);
    await this.first().waitFor({ state: "visible", timeout: 4000 });
    for (let i = 0; i < 20 && !(await this.first().isEnabled()); i++) await page.waitForTimeout(150);
    const name = await nameOf(this);
    await wake();
    if (await this.first().evaluate((el) => el.matches("[data-pad-hold]")).catch(() => false)) {
      await pad.press("b");
      const before = await page.evaluate(() => globalThis.__bbTestBridge?.phase().activeTeamId);
      await pad.setDown(["x"]);
      await page.waitForTimeout(1100);
      await pad.setDown([]);
      await page.waitForTimeout(400);
      const after = await page.evaluate(() => globalThis.__bbTestBridge?.phase().activeTeamId);
      log(`  pad end turn ${String(before)} -> ${String(after)}`);
      return;
    }
    const on = await reach(this);
    if (on === "gone") return;
    if (!on) {
      hole("UNREACHABLE", name);
      return plain.click.call(this, options);
    }
    await page.waitForTimeout(290);
    await pad.press("a");
    await leaveView();
  };
  proto.press = async function (key, options) {
    if (key === "Enter") return proto.click.call(this);
    return plain.press.call(this, key, options);
  };
  proto.focus = async function () {};
  proto.fill = async function (value, options) {
    hole("TYPING", await nameOf(this));
    return plain.fill.call(this, value, options);
  };
  proto.check = async function (options) {
    if (await this.first().isChecked()) return;
    await proto.click.call(this);
    if (!(await this.first().isChecked())) { hole("CHECKBOX", await nameOf(this)); await plain.check.call(this, options); }
  };
  proto.selectOption = async function (wanted, options) {
    const target = await this.first().evaluate((el, w) => [...el.options].findIndex((o, i) => (typeof w === "object" ? i === w.index : o.value === w || o.label === w)), wanted);
    const on = await reach(this);
    if (on !== true) { hole("UNREACHABLE SELECT", await nameOf(this)); return plain.selectOption.call(this, wanted, options); }
    for (let i = 0; i < 60; i++) {
      if ((await this.first().evaluate((el) => el.selectedIndex).catch(() => target)) === target) return;
      await pad.press("right");
      await page.waitForTimeout(60);
    }
    hole("SELECT STUCK", await nameOf(this));
    return plain.selectOption.call(this, wanted, options);
  };
  const escape = page.keyboard.press.bind(page.keyboard);
  page.keyboard.press = async (key) => (key === "Escape" ? pad.press("b") : escape(key));

  const marker = () =>
    page.evaluate(`(() => {
      const scene = ${PITCH_SCENE};
      const mark = scene?.children.list.find((c) => c.name === "pad_marker");
      if (!mark?.visible) return null;
      return scene.pitch.worldToGrid(mark.x, mark.y);
    })()`);
  const menu = () =>
    page.evaluate(() => {
      const focus = document.querySelector("[data-pad-focus]");
      if (!focus) return null;
      const box = focus.closest("[data-decision-dialog], [role=menu], dialog, [data-hotkey-scope], [data-pad-commands]");
      return box?.matches("[data-pad-commands]") ? "commands" : (box?.textContent ?? focus.textContent ?? "?").trim().slice(0, 60);
    });
  const goTo = async (square) => {
    await wake();
    for (let i = 0; i < 6; i++) {
      const open = await menu();
      if (!open) break;
      if (open === "commands") await pad.press("b");
      else { hole("PITCH BEHIND MENU", open); await pad.press("y"); }
    }
    let still = 0;
    for (let i = 0; i < 60; i++) {
      const at = await marker();
      if (!at) { await pad.press("up"); await page.waitForTimeout(80); continue; }
      const dx = Math.sign(square.x - at.x);
      const dy = Math.sign(square.y - at.y);
      if (dx === 0 && dy === 0) return true;
      const off = at.x < -1 || at.y < -1 || at.x > 26 || at.y > 15;
      await (off ? pad.press("y") : pad.press(...HEADINGS[`${dx},${dy}`]));
      const now = await marker();
      still = now && now.x === at.x && now.y === at.y ? still + 1 : 0;
      if (still > 4) await pad.press("y");
      if (still > 10) break;
    }
    hole("MARKER STUCK", JSON.stringify({ square, at: await marker(), menu: await menu() }));
    return false;
  };
  const clickSquare = PitchPage.prototype.clickSquare;
  PitchPage.prototype.clickSquare = async function (square) {
    if (await goTo(square)) return pad.press("a");
    return clickSquare.call(this, square);
  };
  PitchPage.prototype.clickPlayer = async function (ref) {
    return this.clickSquare(await this.squareOf(ref));
  };
  return { holes: () => [...holes].map(([key, count]) => `${String(count)}x ${key}`) };
}

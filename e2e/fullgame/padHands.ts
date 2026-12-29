// @ts-nocheck
import { PitchPage } from "../support/pages/pitch";
import { Pad } from "../support/pad";
import { PITCH_SCENE } from "../support/pitchScene";

const HEADINGS = {
  "1,-1": ["right"], "-1,1": ["left"], "1,1": ["down"], "-1,-1": ["up"],
  "1,0": ["down", "right"], "-1,0": ["up", "left"], "0,1": ["down", "left"], "0,-1": ["up", "right"],
};

const registry = new Map();
let plain = null;
const clickSquare = PitchPage.prototype.clickSquare;

function installOnce(page) {
  if (plain) return;
  const proto = Object.getPrototypeOf(page.locator("html"));
  plain = {};
  for (const name of ["click", "press", "focus", "fill", "selectOption", "check"]) {
    plain[name] = proto[name];
    proto[name] = function (...args) {
      const mine = registry.get(this.page());
      return (mine?.[name] ?? plain[name]).apply(this, args);
    };
  }
  PitchPage.prototype.clickSquare = function (square) {
    const mine = registry.get(this.page);
    return (mine?.clickSquare ?? clickSquare).call(this, square);
  };
  PitchPage.prototype.clickPlayer = async function (ref) {
    return this.clickSquare(await this.squareOf(ref));
  };
}

export async function handsOnPad(page, log) {
  if (process.env["PAD_OFF"]) return { holes: () => [] };
  installOnce(page);
  const mine = {};
  registry.set(page, mine);
  const pad = await Pad.plugIn(page);
  const holes = new Map();
  const typed = new Set();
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

  mine.click = async function (options) {
    if (options?.position || options?.plain) return plain.click.call(this, options);
    await this.first().waitFor({ state: "visible", timeout: options?.timeout ?? 8000 });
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
  mine.press = async function (key, options) {
    if (key === "Enter") return mine.click.call(this);
    return plain.press.call(this, key, options);
  };
  mine.focus = async function () {};
  const typeWith = async (value) => {
    const keyboard = page.getByTestId("pad-keyboard");
    await plainWait(keyboard);
    await pad.setDown(["x"]);
    await page.waitForTimeout(800);
    await pad.setDown([]);
    for (const char of value) {
      if (char === " ") { await pad.press("y"); continue; }
      const key = (c) => keyboard.getByRole("button", { name: c, exact: true });
      if (!(await key(char).count())) {
        const other = char === char.toLowerCase() ? char.toUpperCase() : char.toLowerCase();
        if (await key(other).count()) await mine.click.call(key("Shift"));
        else await mine.click.call(keyboard.getByRole("button", { name: "!?é" }));
      }
      if (!(await key(char).count())) { hole("NO KEY FOR", char); return false; }
      await mine.click.call(key(char));
    }
    await pad.press("b");
    return true;
  };
  const plainWait = (locator) => locator.waitFor({ state: "visible", timeout: 4000 });
  mine.fill = async function (value, options) {
    const type = await this.first().getAttribute("type");
    if (type === "range" || type === "color") {
      if ((await reach(this)) !== true) hole("UNREACHABLE FIELD", await nameOf(this));
      const before = await this.first().inputValue();
      await pad.press("right");
      if ((await this.first().inputValue()) === before) hole("DOES NOT TURN", await nameOf(this));
      return plain.fill.call(this, value, options);
    }
    const name = await nameOf(this);
    const short = value.length <= 14 && !typed.has(name);
    if (!short) return plain.fill.call(this, value, options);
    typed.add(name);
    try {
      await mine.click.call(this);
      if (await typeWith(value)) {
        const now = await this.first().inputValue();
        if (now === value) return;
        hole("TYPED WRONG", `${name}: wanted "${value}", got "${now}"`);
      }
    } catch (error) {
      hole("TYPING", `${name}: ${String(error).split("\n")[0].slice(0, 160)}`);
    }
    await pad.press("b");
    return plain.fill.call(this, value, options);
  };
  mine.check = async function (options) {
    if (await this.first().isChecked()) return;
    await mine.click.call(this);
    if (!(await this.first().isChecked())) { hole("CHECKBOX", await nameOf(this)); await plain.check.call(this, options); }
  };
  mine.selectOption = async function (wanted, options) {
    const target = await this.first().evaluate((el, w) => [...el.options].findIndex((o, i) => (typeof w === "object" ? (w.label === undefined ? i === w.index : o.label === w.label) : o.value === w || o.label === w)), wanted);
    const on = await reach(this);
    if (on !== true) { hole("UNREACHABLE SELECT", await nameOf(this)); return plain.selectOption.call(this, wanted, options); }
    await page.waitForTimeout(290);
    await pad.press("a");
    await leaveView();
    const list = page.getByTestId("pad-options");
    if (await list.waitFor({ state: "visible", timeout: 3000 }).then(() => true, () => false)) {
      const label = await this.first().evaluate((el, i) => el.options[i]?.label, target);
      await mine.click.call(list.getByRole("button", { name: label, exact: true }));
      return;
    }
    hole("SELECT STUCK", await nameOf(this));
    return plain.selectOption.call(this, wanted, options);
  };
  const escape = page.keyboard.press.bind(page.keyboard);
  page.keyboard.press = async (key) => (key === "Escape" ? pad.press("b") : escape(key));

  const marker = async () => {
    let last = await markerNow();
    for (let i = 0; i < 12; i++) {
      await page.waitForTimeout(process.env["PAD_MOTION"] ? 40 : 0);
      const now = await markerNow();
      if (JSON.stringify(now) === JSON.stringify(last)) break;
      last = now;
    }
    return last && { x: Math.round(last.gx), y: Math.round(last.gy) };
  };
  const markerNow = () =>
    page.evaluate(`(() => {
      const scene = ${PITCH_SCENE};
      const mark = scene?.children.list.find((c) => c.name === "pad_marker");
      if (!mark?.visible) return null;
      const { x: gx, y: gy } = scene.pitch.worldToGrid(mark.x, mark.y);
      return { gx, gy, x: mark.x, y: mark.y };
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
  mine.clickSquare = async function (square) {
    if (await goTo(square)) return pad.press("a");
    return clickSquare.call(this, square);
  };
  return { holes: () => [...holes].map(([key, count]) => `${String(count)}x ${key}`) };
}

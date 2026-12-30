import { expect, type Locator, type Page } from "@playwright/test";

const BUTTONS = {
  a: 0, b: 1, x: 2, y: 3, lb: 4, rb: 5, lt: 6, rt: 7, view: 8, menu: 9, r3: 11,
  up: 12, down: 13, left: 14, right: 15,
} as const;

type PadButton = keyof typeof BUTTONS;

type PadWindow = typeof globalThis & { __pad?: { down: readonly number[] } };

const MOST_BUTTONS = 60;

export class Pad {
  private readonly page: Page;
  private constructor(page: Page) {
    this.page = page;
  }

  static async plugIn(page: Page): Promise<Pad> {
    await page.addInitScript(() => {
      const state: { down: readonly number[] } = { down: [] };
      const buttonAt = (index: number) => {
        const pressed = state.down.includes(index);
        return { pressed, touched: pressed, value: pressed ? 1 : 0 };
      };
      Object.assign(globalThis, { __pad: state });
      Object.assign(navigator, {
        getGamepads: () => [
          {
            index: 0,
            id: "Xbox test pad",
            connected: true,
            mapping: "standard",
            axes: [0, 0, 0, 0],
            buttons: Array.from({ length: 17 }, (_, index) => buttonAt(index)),
          },
        ],
      });
    });
    return new Pad(page);
  }

  async wake(): Promise<void> {
    await this.page.evaluate(() => dispatchEvent(new Event("gamepadconnected")));
    const root = this.page.locator("html");
    await expect
      .poll(async () => {
        await this.press("r3");
        return root.getAttribute("data-input");
      })
      .toBe("pad");
  }

  async press(...buttons: PadButton[]): Promise<void> {
    await this.setDown(buttons);
    await this.setDown([]);
  }

  async bumpTo(button: string | Locator): Promise<void> {
    const target = typeof button === "string" ? this.page.getByTestId(button) : button;
    const focused = async () => (await target.getAttribute("data-pad-focus")) !== null;
    for (let press = 0; press < MOST_BUTTONS && !(await focused()); press++)
      await this.press("rb");
    await expect(target).toHaveAttribute("data-pad-focus", "");
  }

  async pressWhile(button: PadButton, shown: Locator): Promise<void> {
    await expect(shown).toBeVisible();
    for (let press = 0; press < MOST_BUTTONS && (await shown.isVisible()); press++)
      await this.press(button);
    await expect(shown).toBeHidden();
  }

  async openWithA(target: Locator): Promise<void> {
    await expect
      .poll(async () => {
        if (!(await target.isVisible())) await this.press("a");
        return target.isVisible();
      })
      .toBe(true);
  }

  async holdUntil(button: PadButton, done: () => Promise<void>): Promise<void> {
    await this.setDown([button]);
    await done();
    await this.setDown([]);
  }

  private async setDown(buttons: readonly PadButton[]): Promise<void> {
    await this.page.evaluate(
      async (down) => {
        const { __pad: pad }: PadWindow = globalThis;
        if (!pad) throw new Error("no test pad");
        pad.down = down;
        await new Promise((resolve) => { requestAnimationFrame(resolve); });
        await new Promise((resolve) => { requestAnimationFrame(resolve); });
      },
      buttons.map((button) => BUTTONS[button])
    );
  }
}

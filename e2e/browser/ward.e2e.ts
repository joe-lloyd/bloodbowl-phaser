import { expect, test } from "@playwright/test";

test("the phone map frames the first three visits and lets you inspect distant locked places", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 780 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.addInitScript(() => {
    localStorage.setItem("low-ward-act-1", JSON.stringify({ lowWard: {
      name: "Renn", club: "Rags", crew: "Human", origin: "Human", talent: "Dodge",
      week: { days: [], honest: true },
      results: [{ side: "draw", number: 0, turns: 2, scorer: "", choice: 0, dead: [], hurt: [] }],
    } }));
  });
  await page.goto("/career");
  const button = (name: string) => page.getByRole("button", { name, exact: true });
  for (const name of ["Bent Penny", "Nell’s yard", "Sluice gates"]) {
    await expect(button(name)).toBeInViewport({ ratio: 0.99 });
  }
  await button("Bent Penny").click();
  await expect(button("Go to Bent Penny")).toBeVisible();
  await button("Close location").click();
  await button("Zoom in").click();
  await button("Places").click();
  await page.locator("#ward-places").getByRole("button", { name: "Crown Stadium" }).click();
  await expect(button("Crown Stadium")).toBeInViewport({ ratio: 0.99 });
  await expect(page.getByText("Sunday · Bring seven fit players.")).toBeVisible();
  await expect(button("Go to Crown Stadium")).toHaveCount(0);
  await button("Close location").click();
  await expect(button("Calendar · Monday")).toBeVisible();
});

import { expect, test } from "../support/padTest";

test("Career is always in the main menu and gains a home shortcut after starting a run", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 780 });
  await page.goto("/");
  const menu = page.getByRole("navigation", { name: "Main menu" });
  const resume = page.getByRole("link", { name: /Continue career/ });
  await expect(menu).toBeVisible();
  await expect(resume).toHaveCount(0);
  await menu.getByRole("link", { name: "Career" }).click();
  await page.getByLabel("Club name").fill("Copper Fins");
  await page.getByRole("button", { name: /Begin Act/ }).click();
  await expect(page.locator(".cw-dialog")).toBeVisible();
  await page.getByRole("link", { name: /Play/ }).click();
  await expect(resume).toContainText("Copper Fins");
  await resume.click();
  await expect(page.locator(".cw-dialog")).toBeVisible();
});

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
  const tour = page.getByRole("region", { name: "Ash’s map tour" });
  await expect(tour).toBeVisible();
  await expect(button("Crown Stadium")).toBeInViewport();
  await button("Next").click();
  await expect(button("Infirmary")).toBeInViewport();
  await button("Next").click();
  for (const name of ["Bent Penny", "Nell’s yard", "Sluice gates"]) {
    await expect(button(name)).toBeInViewport({ ratio: 0.99 });
  }
  await button("Bent Penny").click();
  await expect(tour).toHaveCount(0);
  await expect(button("Go to Bent Penny")).toBeVisible();
  await button("Close location").click();
  await button("Zoom in").click();
  await button("Places").click();
  await page.locator("#ward-places").getByRole("button", { name: "Crown Stadium" }).click();
  await expect(button("Crown Stadium")).toBeInViewport({ ratio: 0.99 });
  await expect(page.getByText("Sunday · Bring seven fit players.")).toBeVisible();
  await expect(button("Go to Crown Stadium")).toHaveCount(0);
  await button("Close location").click();
  await page.reload();
  await expect(button("Calendar · Monday")).toBeVisible();
  await expect(tour).toHaveCount(0);
  await button("Places").click();
  await button("Show Ash’s map tour").click();
  await button("Skip").click();
  await expect(tour).toHaveCount(0);
  await expect(button("Bent Penny")).toBeInViewport();
});

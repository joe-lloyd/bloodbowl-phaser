import { test, expect } from "@playwright/test";

test("loads the game shell headlessly with no page errors", async ({
  page,
}) => {
  const pageErrors: string[] = [];
  page.on("pageerror", (error) => {
    pageErrors.push(error.message);
  });

  await page.goto("/");

  await expect(
    page.getByRole("navigation", { name: "Main menu" })
  ).toBeVisible();
  await expect(page.getByTestId("pitch-sevens")).toBeVisible();
  expect(pageErrors).toEqual([]);
});

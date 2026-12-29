import { test, expect } from "@playwright/test";
test("dashboard and review", async ({ page }) => {
  await page.goto("/?demo=1");
  await expect(page.locator("dialog[open]")).toHaveCount(0);
  await page.getByText("Review game").click();
  await expect(page.locator("article p strong")).toHaveCount(3, {
    timeout: 23000,
  });
  await page.locator("select").selectOption("ending");
  await page.getByLabel("Last", { exact: true }).click();
  await expect(page.locator(".moves .dark")).toContainText("Qg4");
  await page.getByText("Import PGN").click();
  await page.locator("textarea").fill('[White "Tester"]\n\n1. d4 d5 *');
  await page.getByText("Import & review").click();
  await expect(page.locator("select")).toContainText("Tester");
  await page.goto("/history");
  await expect(page.locator(".list")).toContainText("Tester");
});
test("practice", async ({ page }) => {
  for (const [path, a, b, answer] of [
    ["miss-puzzles", "h5", "f7", "Correct!"],
    ["puzzles", "d1", "d8", "Correct!"],
    ["openings", "e2", "e4", "Play Nf3"],
  ]) {
    await page.goto("/" + path + "?demo=1");
    for (const square of [a, b])
      await page
        .locator('[data-square="' + square + '"]')
        .first()
        .click();
    await expect(page.getByText(answer)).toBeVisible();
    if (path === "miss-puzzles") {
      await page.reload();
      await expect(page.getByText("1 / 1 SOLVED")).toBeVisible();
    }
  }
});
test("fallback", async ({ page }) => {
  await page.route("**/engine/*.js", (r) => r.abort());
  await page.goto("/review?demo=1");
  await expect(page.getByText(/Engine offline/)).toBeVisible({
    timeout: 23000,
  });
});

import { test, expect } from "@playwright/test";
import { Chess } from "chess.js";
import { puzzles } from "../src/lib/puzzles";
test("curated answers are legal and use canonical SAN", () => {
  for (const p of puzzles) {
    const board = new Chess(p.fen);
    for (const san of [p.solution, ...(p.continuation ?? [])])
      expect(board.move(san, { strict: true }).san).toBe(san);
    if (p.theme === "Checkmate") expect(board.isCheckmate()).toBe(true);
  }
});
test("trainer filters and reveals a line without marking it solved", async ({
  page,
}) => {
  await page.goto("/puzzles");
  await page.getByLabel("Theme", { exact: true }).selectOption("Fork");
  await page.getByLabel("Rating", { exact: true }).selectOption("mid");
  await expect(page.getByRole("heading", { name: "Royal fork" })).toBeVisible();
  await page.getByRole("button", { name: "Hint" }).click();
  await expect(page.locator(".feedback")).toContainText("queen");
  await page.getByText("Show solution").click();
  await expect(page.locator(".feedback")).toContainText("Nf6+");
  await expect(page.getByText("0 / 1 SOLVED")).toBeVisible();
  await page.getByText("Retry").click();
  await expect(page.locator(".feedback")).toContainText("White to move");
});
test("openings and missed positions link into review", async ({ page }) => {
  await page.goto("/openings?demo=1");
  await page.locator(".drillList button").first().click();
  await page.locator(".sourceGame").first().click();
  await expect(page).toHaveURL(/review.*game=queen/);
  await page.goto("/miss-puzzles?demo=1");
  await page.getByText("Review position").click();
  await expect(page.locator(".moves .dark")).toHaveCount(1);
  await expect(page.locator(".moves button").nth(5)).toHaveAttribute(
    "aria-current",
    "step",
  );
});
test("review and practice boards fit and the move list follows navigation", async ({
  page,
}) => {
  await page.route("**/engine/*.js", (route) => route.abort());
  for (const path of ["puzzles", "miss-puzzles", "openings", "review"]) {
    await page.goto("/" + path + "?demo=1");
    for (const [width, height] of [
      [1280, 720],
      [1024, 600],
      [390, 844],
      [844, 390],
      [640, 360],
    ]) {
      await page.setViewportSize({ width, height });
      const box = (await page.locator(".stage .board").boundingBox())!;
      expect(box.y + box.height, path + " " + width).toBeLessThanOrEqual(
        height,
      );
      expect(box.width).toBeCloseTo(box.height, 0);
      expect(box.x + box.width).toBeLessThanOrEqual(width);
    }
  }
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.locator("select").selectOption("ending");
  await page.getByLabel("Last", { exact: true }).click();
  await expect(page.locator(".moves .dark")).toBeInViewport({ ratio: 0.99 });
  expect(
    await page.locator(".moves").evaluate((el) => el.scrollLeft),
  ).toBeGreaterThan(0);
  await page.getByLabel("First", { exact: true }).click();
  expect(await page.locator(".moves").evaluate((el) => el.scrollLeft)).toBe(0);
});

test("guest review saves an Awful move for replay", async ({ page }) => {
  await page.route("**/engine/*.js", (r) =>
    r.fulfill({
      contentType: "application/javascript",
      body: `
 let black=false;
 onmessage=({data})=>{
 if(data==='uci')postMessage('uciok');
 if(data==='isready')postMessage('readyok');
 if(data.startsWith('position'))black=data.includes(' b ');
 if(data.startsWith('go ')){
 const move=black?'h7h6':'d1d8';
 postMessage('info depth 18 multipv 1 score cp '+(black?650:0)+' pv '+move);
 postMessage('bestmove '+move);
 }
 }
 `,
    }),
  );
  await page.goto("/miss-puzzles");
  await expect(page.getByText("No misses yet")).toBeVisible();
  await page.goto("/review");
  await page.getByText("Import PGN").click();
  await page
    .locator("textarea")
    .fill(
      '[SetUp "1"]\n[FEN "6k1/5ppp/8/8/8/8/5PPP/3R2K1 w - - 0 1"]\n\n1. Rd2 *',
    );
  await page.getByText("Import & review").click();
  await expect(page.locator(".moves .rating")).toHaveAttribute(
    "title",
    "Awful",
  );
  await page.getByLabel("Next", { exact: true }).click();
  await page.getByText(/Try again/).click();
  await expect(page.locator(".training h2")).toContainText("Awful");
  for (const sq of ["d1", "d8"])
    await page
      .locator('.stage [data-square="' + sq + '"]')
      .first()
      .click();
  await expect(page.locator(".feedback")).toContainText("Correct!");
});

test("fork requires the follow-up after an automatic reply", async ({
  page,
}) => {
  await page.goto("/puzzles");
  await page.getByLabel("Theme", { exact: true }).selectOption("Fork");
  for (const square of ["d5", "f6"])
    await page
      .locator('[data-square="' + square + '"]')
      .first()
      .click();
  await expect(page.getByText("Nf6+ Ke7", { exact: true })).toBeVisible();
  await expect(page.getByText("0 / 1 SOLVED")).toBeVisible();
  for (const square of ["f6", "h7"])
    await page
      .locator('[data-square="' + square + '"]')
      .first()
      .click();
  await expect(page.locator(".feedback")).toContainText("Correct!");
  await expect(page.getByText("1 / 1 SOLVED")).toBeVisible();
});

test("underpromotion plays through the fork", async ({ page }) => {
  await page.goto("/puzzles?game=promote-fork");
  await expect(
    page.getByRole("heading", { name: "Choose a promotion" }),
  ).toBeVisible();
  const click = async (square: string) =>
    page
      .locator('[data-square="' + square + '"]')
      .first()
      .click();
  await click("e7");
  await click("e8");
  await page.getByRole("button", { name: "Knight", exact: true }).click();
  await expect(page.getByText("e8=N+ Kd7", { exact: true })).toBeVisible();
  await click("e8");
  await click("f6");
  await expect(page.locator(".feedback")).toContainText("Correct!");
});

test("move strip scrolls without jumping and only the list resizes", async ({
  page,
}) => {
  await page.route("**/engine/*.js", (r) => r.abort());
  await page.goto("/review?demo=1");
  await page.locator("select").selectOption("ending");
  const list = page.locator(".moves"),
    panel = page.locator(".review > article");
  const fixed = (await panel.boundingBox())!.height;
  const start = (await list.locator("button").nth(3).boundingBox())!;
  await page.mouse.move(start.x + 10, start.y + 12);
  await page.mouse.down();
  await page.mouse.move(start.x - 125, start.y + 12, { steps: 8 });
  await page.mouse.up();
  expect(await list.evaluate((e) => e.scrollLeft)).toBeGreaterThan(100);
  await expect(list.locator(".dark")).toHaveCount(0);
  await page.mouse.wheel(0, 180);
  await expect
    .poll(() => list.evaluate((e) => e.scrollLeft))
    .toBeGreaterThan(220);
  await page.getByLabel("Show move list", { exact: true }).click();
  await page
    .getByRole("separator", { name: "Move list height" })
    .scrollIntoViewIfNeeded();
  const handle = (await page
    .getByRole("separator", { name: "Move list height" })
    .boundingBox())!;
  const before = (await list.boundingBox())!.height;
  await page.mouse.move(handle.x + 30, handle.y + 6);
  await page.mouse.down();
  await page.mouse.move(handle.x + 30, handle.y + 96, { steps: 6 });
  await page.mouse.up();
  expect((await list.boundingBox())!.height).toBeGreaterThan(before + 70);
  expect((await panel.boundingBox())!.height).toBe(fixed);
  await page.getByLabel("Last", { exact: true }).click();
  expect(await list.evaluate((e) => e.scrollTop)).toBeGreaterThan(0);
  await page.getByLabel("Show horizontal moves").click();
  await expect(list.locator(".dark")).toBeInViewport({ ratio: 0.99 });
});

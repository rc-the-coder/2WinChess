import { test, expect } from "@playwright/test";
import { Chess, DEFAULT_POSITION } from "chess.js";
import { formatPvSan } from "../src/lib/review";
import { formatEval, whiteScore, whitePercent } from "../src/lib/stockfish";
test("absolute scores", () => {
  for (const [turn, sign] of [
    ["w", 1],
    ["b", -1],
  ] as const) {
    const { cp } = whiteScore("cp", 125, turn);
    expect(formatEval(cp)).toBe(sign === 1 ? "+1.25" : "-1.25");
    for (const value of [3, -3]) {
      const score = whiteScore("mate", value, turn);
      expect(formatEval(undefined, score.mateIn)).toBe(
        sign * value > 0 ? "M3" : "-M3",
      );
      expect(whitePercent(score)).toBe(sign * value > 0 ? 100 : 0);
    }
  }
});
test("Black's winning line stays negative through board flips", async ({
  page,
}) => {
  await page.route("**/engine/*.js", (route) =>
    route.fulfill({
      contentType: "application/javascript",
      body: `
 onmessage=({data})=>{
 if(data==="uci")postMessage("uciok")
 if(data==="isready")postMessage("readyok")
 if(data.startsWith("go ")){
 postMessage("info depth 14 multipv 1 score mate 3 pv e7e5")
 postMessage("info depth 14 multipv 2 score cp 123 pv c7c5")
 postMessage("bestmove e7e5")
 }
 }`,
    }),
  );
  await page.goto("/review?demo=1");
  await page.getByLabel("Next", { exact: true }).click();
  await expect(page.locator("article p strong")).toHaveText(["-M3", "-1.23"]);
  await expect(page.locator(".eval")).toHaveText("-M3");
  await expect(page.locator(".eval div")).toHaveCSS("height", "0px");
  await page.getByText("Flip board").click();
  await expect(page.locator(".eval div")).toHaveCSS("top", "0px");
  await expect(page.locator("article p strong")).toHaveText(["-M3", "-1.23"]);
});
test("import detection and fallback", async ({ page }) => {
  await page.goto("/review?demo=1");
  for (const [pgn, name] of [
    ["1. e4 c5 2. Nf3 d6 *", "B50 Sicilian Defense: Modern Variations"],
    ["1. a3 h6 *", "A00 Anderssen's Opening"],
    [
      '[SetUp "1"]\n[FEN "7k/8/8/8/8/8/P6p/2K5 w - - 0 1"]\n\n1. a4 *',
      "Unknown opening",
    ],
  ]) {
    await page.getByText("Import PGN").click();
    await page.locator("textarea").fill(pgn);
    await page.getByText("Import & review").click();
    await expect(page.locator("article h3").first()).toHaveText(name);
  }
});
test("branch by click, extend by drag and return", async ({ page }) => {
  await page.goto("/review?demo=1");
  const square = (s: string) =>
    page.locator('[data-square="' + s + '"]').first();
  for (const s of ["e2", "e4", "c7", "c5"]) await square(s).click();
  const line = page.getByLabel("Review line");
  await expect(line).toHaveValue("1");
  const from = (await square("g1").boundingBox())!,
    to = (await square("f3").boundingBox())!;
  await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
  await page.mouse.down();
  await page.mouse.move(to.x + to.width / 2, to.y + to.height / 2, {
    steps: 12,
  });
  await page.mouse.up();
  await expect(page.locator(".moves .dark")).toContainText("Nf3");
  // dnd-kit suppresses document clicks for 50 ms after a pointer drop.
  await page.waitForTimeout(75);
  await page.getByText("Return to mainline").click();
  await expect(page.locator(".moves .dark")).toContainText("e4");
  await page.getByLabel("Next", { exact: true }).click();
  await expect(page.locator(".moves .dark")).toContainText("e5");
  await line.selectOption("1");
  await page.getByLabel("Next", { exact: true }).click();
  await expect(page.locator(".moves .dark")).toContainText("Nf3");
});
test("board fits and eval bar flips", async ({ page }) => {
  await page.goto("/review?demo=1");
  for (const [width, height] of [
    [1440, 900],
    [1366, 768],
    [1280, 720],
    [1024, 600],
    [390, 844],
    [844, 390],
  ]) {
    await page.setViewportSize({ width, height });
    const board = (await page.locator(".board").boundingBox())!,
      bar = (await page.locator(".eval").boundingBox())!;
    expect(board.y + board.height).toBeLessThanOrEqual(height);
    expect(board.x + board.width).toBeLessThanOrEqual(width);
    expect(bar.height).toBeCloseTo(board.height);
    expect(bar.x).toBeGreaterThanOrEqual(0);
  }
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.getByLabel("Last", { exact: true }).click();
  await expect(page.locator(".eval")).toHaveText("M0");
  await page.getByText("Flip board").click();
  await expect(page.locator(".eval")).toHaveAttribute("data-flipped", "true");
  await expect(page.locator(".eval")).toHaveText("M0");
});

test("PV formatting stops at stale or malformed moves and handles promotions", () => {
  const game = new Chess();
  game.move("e4");
  expect(formatPvSan(game.fen(), ["e2e4"])).toBe("");
  for (const bad of ["e2e4", "e7e9", "e7e5x", "e7", "e7e5qq"]) {
    expect(formatPvSan(DEFAULT_POSITION, ["e2e4", bad, "e7e5"])).toBe("e4");
  }
  expect(formatPvSan("7k/P7/8/8/8/8/8/7K w - - 0 1", ["a7a8q"])).toBe("a8=Q+");
  const pv = ["e2e4", "e7e5", "g1f3", "b8c6", "f1b5", "a7a6"];
  expect(formatPvSan(DEFAULT_POSITION, pv)).toBe("e4 e5 Nf3 Nc6 Bb5");
  expect(formatPvSan(DEFAULT_POSITION, pv, 2)).toBe("e4 e5");
});

test("review stays synchronized through arrows and move pills", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("/review?demo=1");
  const arrow = (name: string) =>
    page.getByRole("button", { name, exact: true });
  const piece = (square: string, type: string) =>
    page.locator(`[data-square="${square}"] [data-piece="${type}"]`).first();
  await expect(page.locator("article p strong")).toHaveCount(3, {
    timeout: 23000,
  });
  await expect(arrow("First")).toBeDisabled();
  await arrow("Next").click();
  await expect(piece("e4", "wP")).toBeVisible();
  await expect(page.getByText(/Black to move/)).toBeVisible();
  await expect(page.locator("article p strong")).toHaveCount(3, {
    timeout: 23000,
  });
  await arrow("Previous").click();
  await expect(piece("e2", "wP")).toBeVisible();
  await arrow("Last").click();
  await expect(arrow("Next")).toBeDisabled();
  await expect(piece("f7", "wQ")).toBeVisible();
  await page.locator(".moves button").nth(2).click();
  await expect(piece("h5", "wQ")).toBeVisible();
  await arrow("First").click();
  await expect(page.getByText(/White to move/)).toBeVisible();
  await page.locator("select").selectOption("ending");
  await arrow("Last").click();
  await arrow("First").click();
  await expect(piece("c1", "wK")).toBeVisible();
  await expect(arrow("Previous")).toBeDisabled();
  expect(errors).toEqual([]);
});

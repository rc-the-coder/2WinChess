import { test, expect } from "@playwright/test";
import { Chess } from "chess.js";
import { readTiming, pressure, type Timing } from "../src/lib/clock-report";
import type { GameRecord } from "../src/types/chess";
import type { MoveRecord } from "../src/lib/analysis-cache";
const pgn =
  '[TimeControl "60+1"]\n[White "Alice"]\n[Black "Bob"]\n\n1. e4 {[%clk 0:00:11]} e5 2. Nf3 {[%clk 0:00:04.5]} Nc6 {[%clk 0:00:02]} *';
const source = {
  verified: true,
  provider: "chesscom",
  externalId: "live-125",
  url: "https://www.chess.com/game/125",
  white: { name: "Alice" },
  black: { name: "Bob" },
  signature: "test",
  contentHash: "test",
};
const board = new Chess();
board.loadPgn(pgn);
const game = {
  pgn,
  moves: board.history({ verbose: true }),
  source,
} as unknown as GameRecord;
test("clock gaps never shift players and only verified live games match", () => {
  expect(readTiming(game)).toMatchObject({
    threshold: 12,
    seconds: [11, null, 4.5, 2],
  });
  expect(readTiming(game, pgn.replace("Nc6", "d6"))).toBeUndefined();
  expect(
    readTiming(game, pgn, { ...game.source!, verified: false }),
  ).toBeUndefined();
  expect(readTiming(game, pgn, { ...game.source!, correspondence: true })).toBe(
    "daily",
  );
  expect(
    readTiming(game, pgn, { ...game.source!, externalId: "daily-125" }),
  ).toBe("daily");
});
test("late losses carry more weight, forced moves are skipped", () => {
  const records = [0, 100, -200, 200].map(
    (cp) =>
      ({
        evalBefore: { cp: 0 },
        evalAfter: { cp },
        countsForAccuracy: true,
        rating: "5",
      }) as MoveRecord,
  );
  const timing = readTiming(game) as Timing;
  const result = pressure(game, records, timing, false);
  expect(result.best.ply).toBe(1);
  expect(result.worst?.ply).toBe(3);
  expect(result.score).toBeLessThan((100 + result.worst!.accuracy) / 2);
  expect(pressure(game, records, timing, true).best.ply).toBe(4);
  expect(pressure(game, records, timing, true).best.accuracy).toBeCloseTo(
    result.worst!.accuracy,
  );
  expect(
    pressure(
      game,
      records.map((r, i) => (i === 2 ? { ...r, rating: "forced" } : r)),
      timing,
      false,
    ).score,
  ).toBe(100);
});
test("old verified game fetches clocks and jumps to low-time decisions", async ({
  page,
}) => {
  let requests = 0;
  await page.route("**/api/import", (route) =>
    route.fulfill({
      json: route.request().postDataJSON().check
        ? [source]
        : {
            id: "cc-live-125",
            source,
            pgn: requests++ ? pgn : pgn.replace(/\{[^}]*\}/g, ""),
          },
    }),
  );
  await page.goto("/review");
  await page.getByText("Import PGN").click();
  await page.locator("textarea").fill(source.url);
  await page.getByText("Import & review").click();
  await page.getByRole("button", { name: "Clocks", exact: true }).click();
  const card = page.locator(".clockCard");
  await expect(card).toContainText("Low time at 0:12");
  await expect(card.locator("svg")).toHaveCount(2);
  await card.getByRole("button").filter({ hasText: "Nc6" }).click();
  await expect(page.locator(".moves .reportHit")).toContainText("Nc6");
  await page.getByLabel("Previous", { exact: true }).click();
  await expect(page.locator(".reportHit")).toHaveCount(0);

  await page.locator(".liveToggle").click();
  const clocks = page.locator(".liveClocks time");
  await expect(clocks.first()).toHaveText("0:04.5");
  await expect(clocks.last()).toHaveAttribute("title", "No clock data");
  await page.keyboard.press("ArrowRight");
  await expect(clocks.last()).toHaveText("0:02");
  await expect(card.locator(".nameTime")).toHaveText(["0:04.5", "0:02"]);
  await expect(page.locator(".moves .dark")).toContainText("Nc6");
  await page.getByRole("button", { name: "Analysis", exact: true }).click();
  await page.keyboard.press("ArrowLeft");
  await expect(page.locator(".moves .dark")).toContainText("Nf3");
  await page.locator(".gameChoice select").focus();
  await page.keyboard.press("ArrowLeft");
  await expect(page.locator(".moves .dark")).toContainText("Nf3");
  await page.getByRole("button", { name: "Report", exact: true }).click();
  await expect(page.locator(".gameReport .nameTime").first()).toHaveText(
    "0:04.5",
  );
  await expect(page.locator(".moves .rating")).toHaveCount(4);
  const bucket = page.locator(".reportCount").filter({ hasText: "2" }).first();
  await bucket.click({ timeout: 2500 });
  const tier = await bucket.getAttribute("data-tier");
  const hits = page.locator(".moves .reportHit");
  await expect(hits).toHaveCount(
    await page.locator('.moves [data-rating="' + tier + '"]').count(),
  );
  await expect(hits.last().locator(".notation")).toHaveCSS(
    "color",
    "rgb(250, 204, 21)",
  );
  await expect(page.locator(".moves .dark.reportHit")).toHaveCount(1);
  await bucket.click();
  await expect(hits).toHaveCount(0);
  expect(requests).toBe(2);
});

test("pasted annotations hold each clock independently without verifying the report", async ({
  page,
}) => {
  await page.goto("/review");
  await page.getByText("Import PGN").click();
  await page
    .locator("textarea")
    .fill(
      pgn.replace("Nc6 {[%clk 0:00:02]}", "Nc6 {[%clk 0:01:04]} 3. Bb5 a6"),
    );
  await page.getByText("Import & review").click();
  await page.locator(".liveToggle").click();
  await page.getByLabel("Last", { exact: true }).click();
  await expect(page.locator(".liveClocks time")).toHaveText(["0:04.5", "1:04"]);
  await expect(page.locator(".sourceLabel")).toHaveText("Unverified PGN");
});

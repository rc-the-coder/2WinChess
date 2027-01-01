import { estimatedRating } from "../src/lib/game-rating";
import { verifyGame } from "../src/server/verify-game";
import { test, expect } from "@playwright/test";
test("PGN tags and URLs cannot assert a verified game", async ({ page }) => {
  await page.goto("/review");
  await page.getByText("Import PGN").click();
  await page
    .locator("textarea")
    .fill(
      '[White "Claimed"]\n[WhiteElo "2900"]\n[Black "Guest"]\n[Site "https://www.chess.com/game/live/124"]\n[Result "1-0"]\n\n1. e4 e5 2. Nf3 1-0',
    );
  await page.getByText("Import & review").click();
  await page.getByRole("button", { name: "Report", exact: true }).click();
  const report = page.locator(".gameReport");
  await expect(report).toContainText("Unverified PGN");
  await expect(report).toContainText("Estimated (accuracy only)");
  await expect(report).toContainText("Claimed");
  await expect(report).toContainText("2900");
  await expect(
    report.getByRole("row").filter({ hasText: "Endgame" }),
  ).toContainText("N/A");
  await expect(report.locator("img")).toHaveCount(0);
  await page.goto("/history");
  await expect(page.locator(".cards h2")).toHaveText(["0", "0", "0", "0"]);
  await expect(page.locator(".list")).toContainText("Unverified PGN");
});

test("rating blend is player-specific and bounded even for perfect play", () => {
  expect(estimatedRating(100)).toBe(2600);
  expect(estimatedRating(100, 814)).toBe(1114);
  expect(estimatedRating(0, 2400)).toBe(2100);
  expect(estimatedRating(50, 800)).toBe(769);
});
test("Lichess requires matching moves, player names and independent ratings", () => {
  const white = { name: "Alice", rating: 810 },
    black = { name: "Bob", rating: 917 };
  const data = {
    provider: "lichess" as const,
    externalId: "AbCd1234",
    moves: "d4 d5",
  };
  const pgn = '[White "Alice"]\n[Black "Bob"]\n[WhiteElo "810"]\n\n1. d4 d5 *';
  expect(verifyGame(pgn, white, black, data)).toBe(true);
  expect(verifyGame(pgn.replace("810", "2800"), white, black, data)).toBe(
    false,
  );
  expect(verifyGame(pgn.replace("Bob", "Other"), white, black, data)).toBe(
    false,
  );
  expect(verifyGame(pgn, white, { name: "Bob" }, data)).toBe(false);
  expect(verifyGame(pgn, white, black, { ...data, moves: "d4 Nf6" })).toBe(
    false,
  );
  expect(verifyGame(pgn, white, black, { ...data, moves: "d4" })).toBe(false);
});

test("reimport replaces an unverified game with the confirmed players", async ({
  page,
}) => {
  let verified = false;
  await page.route("**/api/import", (route) => {
    const source = {
      verified,
      provider: "chesscom",
      externalId: "live-125",
      url: "https://www.chess.com/game/125",
      contentHash: "test",
      signature: verified ? "second" : "first",
      ...(verified
        ? {
            white: { name: "Alice", rating: 814 },
            black: { name: "Bob", rating: 826 },
          }
        : {}),
    };
    return route.fulfill({
      json: route.request().postDataJSON().check
        ? [source]
        : {
            id: "cc-live-125",
            source,
            pgn: '[White "Alice"]\n[Black "Bob"]\n\n1. e4 e5 *',
          },
    });
  });
  await page.goto("/review");
  for (const confirmed of [false, true]) {
    verified = confirmed;
    await page.getByText("Import PGN").click();
    await page.locator("textarea").fill("https://www.chess.com/game/125");
    await page.getByText("Import & review").click();
    const report = page.locator(".gameReport");
    if (!(await report.isVisible()))
      await page.getByRole("button", { name: "Report", exact: true }).click();
    await expect(report).toContainText(
      confirmed ? "Verified" : "Unverified PGN",
    );
    await expect(report).toContainText("Alice");
    await expect(report).toContainText("Bob");
  }
});

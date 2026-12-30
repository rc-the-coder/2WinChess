import { test, expect } from "@playwright/test";
import { Chess } from "chess.js";
import {
  classify,
  retryRating,
  savedRating,
  type Analysis,
} from "../src/lib/ratings";
import { AnalysisCache, positionKey } from "../src/lib/analysis-cache";

const fen = "2kr4/1p1n4/2b5/8/5B2/5Q2/4B3/6K1 w - - 0 1";
test("forced recapture and only king escape override labels, mate loss and accuracy", () => {
  const c = new Chess(fen);
  c.move("Qxc6+");
  for (const [board, san] of [
    [c, "bxc6"],
    [new Chess("6k1/7Q/6K1/8/8/8/8/8 b - - 0 1"), "Kf8"],
  ] as const) {
    expect(board.inCheck()).toBe(true);
    expect(board.moves()).toEqual([san]);
    const move = board.move(san);
    expect(classify(move)).toBe("forced");
    expect(savedRating({ ...move, classification: "brilliant" })).toBe(
      "forced",
    );
    const before: Analysis = {
      mock: false,
      bestMoveUci: move.lan,
      lines: [{ rank: 1, san, mateIn: -1 }],
    };
    const after: Analysis = {
      mock: false,
      lines: [{ rank: 1, san: "", mateIn: 1 }],
    };
    expect(classify(move, before, after, true)).toBe("forced");
    const cache = new AnalysisCache();
    cache.put(positionKey(move.before, 18), before);
    cache.put(positionKey(move.after, 18), after);
    const record = cache.record(move, "main", 18, false);
    expect(record).toMatchObject({
      rating: "forced",
      countsForAccuracy: false,
    });
    expect(retryRating(record?.rating)).toBe(false);
  }
});
test("reopened legacy move without coordinates replays FX, forced response has no effects", async ({
  page,
}) => {
  const board = new Chess(fen);
  const moves = ["Qxc6+", "bxc6"].map((san) => {
    const m = board.move(san);
    return {
      before: m.before,
      after: m.after,
      san,
      classification: "brilliant",
    };
  });
  await page.route("**/engine/*.js", (r) => r.abort());
  await page.goto("/");
  await page.getByText("Review your first game").waitFor();

  const example = new Chess();
  const otherMoves = [
    "e4",
    "e5",
    "Nf3",
    "Nc6",
    "Bc4",
    "Bc5",
    "d3",
    "d6",
    "O-O",
  ].map((san, i) => {
    const move = example.move(san);
    return {
      before: move.before,
      after: move.after,
      san,
      classification: [
        "Book",
        "best",
        "great",
        "excellent",
        "good",
        "inaccuracy",
        "mistake",
        "blunder",
        "miss",
      ][i],
    };
  });
  await page.evaluate(
    async ({ moves, otherMoves }) => {
      const key = "library:guest:" + localStorage.getItem("2win:deviceId");
      const req = indexedDB.open("keyval-store");
      req.onupgradeneeded = () => req.result.createObjectStore("keyval");
      await new Promise<void>((resolve, reject) => {
        req.onsuccess = () => {
          const tx = req.result.transaction("keyval", "readwrite");
          tx.objectStore("keyval").put(
            {
              games: [
                {
                  id: "old",
                  white: "White",
                  black: "Black",
                  result: "*",
                  opening: "Test",
                  moves,
                },
                {
                  id: "ratings",
                  white: "Rating",
                  black: "Test",
                  result: "*",
                  opening: "Test",
                  moves: otherMoves,
                },
              ],
              solved: [],
              misses: [],
            },
            key,
          );
          tx.oncomplete = () => {
            req.result.close();
            resolve();
          };
          tx.onerror = () => reject(tx.error);
        };
        req.onerror = () => reject(req.error);
      });
    },
    { moves, otherMoves },
  );
  await page.goto("/review?game=old");
  const first = page.locator(".moves button").first();
  await first.click();
  await expect(page.locator(".board .rating")).toHaveAttribute(
    "title",
    "Stunning",
  );
  await expect(page.locator(".impact .streak")).toHaveCount(2);
  await expect(page.locator(".impact")).toHaveCSS("opacity", "1");
  await expect(page.locator(".impact")).toHaveCount(0);
  await first.click();
  await expect(page.locator(".impact")).toBeVisible();
  const toggle = page.getByRole("button", { name: "Hype FX" });
  await toggle.click();
  await expect(page.locator(".impact")).toHaveCount(0);
  await toggle.click();
  await expect(page.locator(".impact")).toBeVisible();
  await page.getByLabel("Next", { exact: true }).click();
  await expect(page.locator(".board .rating")).toHaveAttribute(
    "title",
    "Forced",
  );
  await expect(page.locator(".impact")).toHaveCount(0);
  await expect(page.getByText(/Try again/)).toHaveCount(0);
  await page.locator("select").selectOption("ratings");
  for (const [i, name] of [
    "Opening",
    "Best",
    "Critical",
    "Excellent",
    "Solid",
    "Inaccuracy",
    "Mistake",
    "Awful",
    "Miss",
  ].entries()) {
    const chip = page.locator(".moves button").nth(i);
    await chip.click();
    await expect(chip.locator(".rating")).toHaveAttribute("title", name);
    await expect(page.locator(".board .rating")).toHaveAttribute("title", name);
    await expect(page.locator(".board .rating svg")).toBeVisible();
  }
});

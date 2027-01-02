import { test, expect } from "@playwright/test";
import { Chess } from "chess.js";
import {
  AnalysisCache,
  positionKey,
  matchedKey,
  reviewDepth,
} from "../src/lib/analysis-cache";
import { classify, type Analysis } from "../src/lib/ratings";
function line(
  depth: number,
  cp: number,
  bestMoveUci: string,
  san: string,
  mateIn?: number,
): Analysis {
  return {
    mock: false,
    depth,
    bestMoveUci,
    lines: [
      { rank: 1, san, cp: mateIn === undefined ? cp : undefined, mateIn },
    ],
  };
}
test("Auto transition waits for a matched pass and isolates branches", () => {
  const cache = new AnalysisCache();
  const e4 = new Chess().move("e4"),
    d4 = new Chess().move("d4");
  const target = reviewDepth(e4.before, 20, "auto"),
    next = reviewDepth(e4.after, 21, "auto");
  expect([target, next]).toEqual([18, 19]);
  cache.put(positionKey(e4.before, target), line(18, 0, "e2e4", "e4"));
  cache.put(positionKey(e4.after, next), line(19, -900, "e7e5", "e5"));
  cache.put(positionKey(e4.after, target), line(14, -800, "e7e5", "e5"));
  expect(cache.record(e4, "main", target, false)).toBeUndefined();
  cache.put(matchedKey(e4.after, 18), line(18, 5, "e7e5", "e5"));
  const main = cache.record(e4, "main", target, false)!;
  expect(main).toMatchObject({
    rating: "7",
    variationId: "main",
    ratingDepth: 18,
    evalBefore: { cp: 0 },
    evalAfter: { cp: 5 },
    bestMoveUci: "e2e4",
  });
  expect(Object.isFrozen(main) && Object.isFrozen(main.evalAfter)).toBeTruthy();
  cache.put(positionKey(d4.after, target), line(18, -500, "e7e5", "e5"));
  expect(cache.record(d4, "branch", target, false)).toMatchObject({
    rating: "1",
    variationId: "branch",
    playedMoveUci: "d2d4",
  });
  expect(cache.record(e4, "main", target, false)).toBe(main);
  cache.put(positionKey(e4.before, target), line(18, 0, "d2d4", "d4"));
  expect(cache.record(e4, "main", target, false)?.bestMoveUci).toBe("d2d4");
});
test("best moves survive score disagreement and decisive positions saturate", () => {
  const c = new Chess();
  for (const m of [c.move("e4"), c.move("e5")]) {
    const side = m.color === "w" ? 1 : -1;
    const other = m.color === "w" ? "d2d4" : "d7d5";
    const after = (cp: number) => line(18, side * cp, other, "");
    const best = line(18, 0, m.lan, m.san);
    expect(classify(m, best, after(-1300))).toBe("7");
    expect(classify(m, best, line(18, 0, other, "", -side * 2))).not.toBe("1");
    expect(classify(m, after(1300), after(1000))).toBe("6");
    expect(classify(m, after(-1000), after(-1300))).toBe("6");
    expect(classify(m, after(0), after(-400))).toBe("1");
  }
});
test("a mating sacrifice stays provisional at depth 19 and slower mates are penalized", () => {
  const m = new Chess("2kr4/1p1n4/8/8/5B2/5Q2/4B3/6K1 w - - 0 1").move("Qc6+");
  const cache = new AnalysisCache();
  cache.put(positionKey(m.before, 19), line(19, 0, m.lan, m.san, 2));
  for (const [distance, rating] of [
    [1, "7"],
    [2, "3"],
    [5, "2"],
  ] as const) {
    cache.put(
      positionKey(m.after, 19),
      line(19, 0, "b7c6", "bxc6 Ba6#", distance),
    );
    const record = cache.record(m, "sac", 19, false);
    expect(record?.rating).toBe(rating);
    expect(record?.stunningCandidate).toBe(distance === 1 ? 2 : undefined);
  }
});

test("queen-sacrifice badge and arrow agree after a matched depth upgrade", async ({
  page,
}) => {
  await page.route("**/engine/*.js", (r) =>
    r.fulfill({
      contentType: "application/javascript",
      body: `
 let black=false;
 onmessage=({data})=>{
 if(data==="uci")postMessage("uciok");
 if(data==="isready")postMessage("readyok");
 if(data.startsWith("position"))black=data.includes(" b ");
 if(data.startsWith("go ")){
 const depth=Number(data.split(" ")[2]);
 const pv=black?"b7c6 e2a6":"f3c6 b7c6 e2a6";
 if(black&&depth===18)console.log("matched queen reply");
 postMessage("info depth "+depth+" multipv 1 score "+(black?"mate -1":"cp 120")+" pv "+pv);
 postMessage("bestmove "+pv.split(" ")[0]);
 }
 }
 `,
    }),
  );
  const matched = page.waitForEvent(
    "console",
    (m) => m.text() === "matched queen reply",
  );
  await page.goto("/review");
  await page.getByText("Import PGN").click();
  await page
    .locator("textarea")
    .fill(
      '[SetUp "1"]\n[FEN "2kr4/1p1n4/8/8/5B2/5Q2/4B3/6K1 w - - 0 1"]\n\n1. Qc6+ *',
    );
  await page.getByText("Import & review").click();
  await matched;
  await expect(page.locator('.board marker[id$="f3-c6"]')).toHaveCount(1);
  await expect(page.locator('.moves [data-rating="9"]')).toHaveAttribute(
    "title",
    "Stunning",
  );
  await page.getByLabel("Next", { exact: true }).click();
  await expect(page.locator(".impact .streak")).toHaveCount(2);
  await expect(page.locator(".impact")).toHaveCSS("pointer-events", "none");
  await expect(page.locator(".review article")).toContainText("Qc6+ Stunning");
  await page.getByLabel("Previous", { exact: true }).click();
  await expect(page.locator(".impact")).toHaveCount(0);

  await page.getByRole("button", { name: "Report", exact: true }).click();
  const row = page.getByRole("row").filter({ hasText: "Stunning!" });
  await expect(row.getByRole("cell")).toHaveText(["1", "0"]);
  await expect(row.locator('[data-rating="9"]')).toBeVisible();
  await row.getByRole("button").click();
  const hit = page.locator('.moves [aria-current="step"] .notation');
  await expect(hit).toContainText("Qc6+");
  await expect(hit).toHaveCSS("color", "rgb(250, 204, 21)");
});

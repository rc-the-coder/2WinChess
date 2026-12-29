import { test, expect } from "@playwright/test";
import { classify, type Analysis } from "../src/lib/ratings";
import { Chess } from "chess.js";
import { linkKey } from "../src/lib/chesscom-link";
test("ratings use absolute scores and prioritize forced mates", () => {
  const c = new Chess();
  const w = c.move("e4"),
    b = c.move("e5");
  const line = (cp: number, mateIn?: number): Analysis => ({
    mock: false,
    lines: [{ rank: 1, san: "d4", cp, mateIn }],
  });
  expect(classify(w, line(0, 3), line(102), true)).toBe("2b");
  expect(classify(b, line(0, -2), line(-90), true)).toBe("2b");
  expect(classify(w, line(0), line(0, -1))).toBe("1");
  expect(classify(b, line(0), line(0, 1))).toBe("1");
  expect(classify(b, line(-250), line(-50))).toBe("2b");
  expect(classify(b, line(-50), line(-250))).toBe("6");
  expect(
    linkKey("https://www.chess.com/analysis/game/live/12345?tab=review"),
  ).toBe("live-12345");
  expect(
    linkKey("https://www.chess.com.example.org/game/live/12345"),
  ).toBeUndefined();
});
test("cached positions survive navigation and reload, variations stay independent", async ({
  page,
}) => {
  await page.route("**/engine/*.js", (route) =>
    route.fulfill({
      contentType: "application/javascript",
      body: `
 let fen=''
 onmessage=({data})=>{
 if(data==='uci')postMessage('uciok')
 if(data==='isready')postMessage('readyok')
 if(data.startsWith('position fen '))fen=data
 if(data.startsWith('go ')){
 const score=fen.includes(' b ')?(fen.includes('3P4')?220:110):42
 setTimeout(()=>{postMessage('info depth 14 multipv 1 score cp '+score+' pv '+(score===42?'e2e4':'e7e5'));postMessage('bestmove e2e4')},180)
 }
 }`,
    }),
  );
  await page.goto("/review?demo=1");
  const bar = page.locator(".eval");
  await expect(bar).toHaveText("+0.42");
  await page.getByLabel("Next", { exact: true }).click();
  await expect(bar).toHaveText("-1.10");
  await page.getByLabel("Previous", { exact: true }).click();
  await expect(bar).toHaveText("+0.42");
  await expect(page.locator(".pending")).toHaveCount(0);
  for (const s of ["d2", "d4"])
    await page
      .locator('[data-square="' + s + '"]')
      .first()
      .click();
  await expect(bar).toHaveText("-2.20");
  await page.getByText("Return to mainline").click();
  await page.getByLabel("Next", { exact: true }).click();
  await expect(bar).toHaveText("-1.10");
  await page.route("**/engine/*.js", (r) => r.abort());
  await page.reload();
  await expect(bar).toHaveText("+0.42");
  await page.getByLabel("Next", { exact: true }).click();
  await expect(bar).toHaveText("-1.10");
});
test("legal moves, capture rings and blocked moves", async ({ page }) => {
  await page.goto("/review?demo=1");
  const sq = (s: string) => page.locator('[data-square="' + s + '"]').first();
  await sq("e2").click();
  await expect(sq("e4").locator(".bubble.quiet")).toBeVisible();
  await sq("e5").click();
  await expect(page.getByLabel("Previous", { exact: true })).toBeDisabled();
  await page.locator(".moves button").nth(5).click();
  await sq("h5").click();
  await expect(sq("f7").locator(".bubble.capture")).toBeVisible();
  await expect(page.locator(".board [contenteditable=true]")).toHaveCount(0);
  await expect(sq("h5")).toHaveCSS("user-select", "none");
});

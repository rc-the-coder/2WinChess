import { test, expect } from "@playwright/test";
import { formatEval, whiteScore } from "../src/lib/stockfish";

test("off-turn selections are silent, duplicate taps do not replay moves, legal captures work", async ({
  page,
}) => {
  await page.addInitScript(() => {
    const start = AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start = function (at) {
      document.body.dataset.sounds = String(
        Number(document.body.dataset.sounds ?? 0) + 1,
      );
      return start.call(this, at);
    };
    const animate = Element.prototype.animate;
    Element.prototype.animate = function (...args) {
      if (JSON.stringify(args[0]).includes("#ef444499"))
        document.body.dataset.illegal = "true";
      return animate.apply(this, args);
    };
  });
  await page.goto("/review?demo=1");
  const sq = (s: string) =>
    page.locator('.board [data-square="' + s + '"]').first();
  await sq("e7").dblclick();
  await expect(page.locator(".bubble")).toHaveCount(0);
  await sq("e2").click();
  await sq("a7").click();
  await expect(sq("e4").locator(".bubble")).toBeVisible();
  expect(await page.locator("body").getAttribute("data-sounds")).toBeNull();
  await sq("e4").dblclick();
  await expect(page.locator(".bubble")).toHaveCount(0);
  await expect(page.locator("body")).toHaveAttribute("data-sounds", "1");
  await sq("d7").click();
  await sq("d5").dblclick();
  await sq("e4").click();
  await sq("d5").dblclick();
  await expect(page.locator(".moves .dark")).toContainText("exd5");
  await expect(page.locator("body")).toHaveAttribute("data-sounds", "3");
  expect(await page.locator("body").getAttribute("data-illegal")).toBeNull();
});
test("mate only marks vacant neighbors and winning king, even flipped", async ({
  page,
}) => {
  await page.goto("/review?demo=1");
  const last = page.getByLabel("Last", { exact: true });
  await last.click();
  const marked = page.locator(".board [data-square]:has(.mateTrap)");
  const crown = page.getByRole("img", { name: "Winning king" });
  await expect(crown).toHaveCount(1);
  expect(
    await crown.evaluate((el) =>
      el.closest("[data-square]")?.getAttribute("data-square"),
    ),
  ).toBe("e1");
  expect(
    await marked.evaluateAll((nodes) =>
      nodes.map((n) => n.getAttribute("data-square")).sort(),
    ),
  ).toEqual(["d7", "e7"]);
  await page.getByText("Flip board").click();
  await expect(page.locator("[data-square=e1] .winnerCrown")).toBeVisible();
  await page.getByLabel("Previous", { exact: true }).click();
  await expect(marked).toHaveCount(0);
  await expect(crown).toHaveCount(0);
  await page.getByText("Import PGN").click();
  await page.locator("textarea").fill("1. f3 e5 2. g4 Qh4# 0-1");
  await page.getByText("Import & review").click();
  await page.waitForURL(/review\?game=/);
  await last.click();
  await expect(page.locator("[data-square=e8] .winnerCrown")).toBeVisible();
  await expect(page.locator("[data-square=f2] .mateTrap")).toBeVisible();
  await page.locator(".moves button").first().click();
  await expect(crown).toHaveCount(0);
  await expect(marked).toHaveCount(0);
});
test("large cp values stay numeric, horizontal pill shows early search depth", async ({
  page,
}) => {
  expect(formatEval(whiteScore("cp", 32000, "b").cp)).toBe("-320.00");
  expect(formatEval(undefined, 1)).toBe("M1");
  await page.route("**/engine/*.js", (r) =>
    r.fulfill({
      contentType: "application/javascript",
      body: `
 onmessage=({data})=>{
 if(data==='uci')postMessage('uciok')
 if(data==='isready')postMessage('readyok')
 if(data.startsWith('go ')){
 postMessage('info depth 12 multipv 1 score cp 323 pv e2e4')
 postMessage('bestmove e2e4')
 }
 }`,
    }),
  );
  await page.goto("/review?demo=1");
  const pill = page.locator(".eval span");
  await expect(pill).toHaveText("+3.23");
  await expect(pill).toHaveCSS("writing-mode", "horizontal-tb");
  await expect(page.locator(".searchLimit")).toContainText("Depth 12/18");
  const bounds = (await pill.boundingBox())!,
    rail = (await page.locator(".eval").boundingBox())!;
  expect(bounds.width).toBeGreaterThan(bounds.height);
  expect(bounds.x + bounds.width / 2).toBeCloseTo(rail.x + rail.width / 2, 0);
  expect(bounds.y + bounds.height / 2).toBeCloseTo(rail.y + rail.height / 2, 0);
});
test("time cap preserves the last engine line", async ({ page }) => {
  await page.addInitScript(() => {
    const delay = window.setTimeout.bind(window);
    window.setTimeout = ((
      handler: TimerHandler,
      ms?: number,
      ...args: unknown[]
    ) =>
      delay(
        handler,
        ms === 180000 ? 550 : ms,
        ...args,
      )) as typeof window.setTimeout;
  });
  await page.route("**/engine/*.js", (r) =>
    r.fulfill({
      contentType: "application/javascript",
      body: `
 onmessage=({data})=>{
 if(data==='uci')postMessage('uciok')
 if(data==='isready')postMessage('readyok')
 if(data.includes('movetime')){postMessage('info depth 10 multipv 1 score cp 20 pv e2e4');postMessage('bestmove e2e4')}
 else if(data.startsWith('go '))postMessage('info depth 15 multipv 1 score mate 3 pv e2e4')
 }`,
    }),
  );
  await page.goto("/review?demo=1");
  await expect(page.locator(".eval span")).toHaveText("M3");
  await expect(page.locator(".searchLimit")).toContainText(
    "Depth 15/18 · 180s time cap",
  );
});

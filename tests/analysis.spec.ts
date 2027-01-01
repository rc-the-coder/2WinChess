import { test, expect } from "@playwright/test";
import { Chess, DEFAULT_POSITION } from "chess.js";
import {
  positionKey,
  reviewDepth,
  AnalysisCache,
} from "../src/lib/analysis-cache";
import { classify, type Analysis } from "../src/lib/ratings";
test("mate distance is counted in the moving side's moves", () => {
  for (const color of ["w", "b"]) {
    const side = color === "w" ? 1 : -1;
    const m = new Chess(
      DEFAULT_POSITION.replace(" w ", " " + color + " "),
    ).move(side === 1 ? "e4" : "e5");
    const mate = (n: number): Analysis => ({
      mock: false,
      lines: [{ rank: 1, san: m.san, mateIn: side * n }],
    });
    expect(classify(m, mate(1), mate(3))).toBe("2");
    expect(classify(m, mate(3), mate(3))).toBe("3");
    expect(classify(m, mate(3), mate(2))).toBe("7");
    expect(classify(m, mate(1), mate(0))).toBe("7");
    expect(
      classify(m, mate(1), {
        mock: false,
        terminal: { cp: side * 900 },
        lines: [],
      }),
    ).toBe("2b");
  }
  const m = new Chess("4k3/5p2/8/8/2B5/8/8/3QK3 w - - 0 1").move("Bxf7+");
  const before = { mock: false, lines: [{ rank: 1, san: m.san, mateIn: 3 }] };
  const reply = (mateIn: number) => ({
    mock: false,
    lines: [{ rank: 1, san: "Kxf7", mateIn }],
  });
  expect(classify(m, before, reply(2))).toBe("7");
  expect(classify(m, before, reply(4))).toBe("2");
});
test("transposition keys, LRU eviction and Auto depth", () => {
  const f = DEFAULT_POSITION,
    cache = new AnalysisCache(2);
  const key = positionKey(f, 18),
    a = { mock: false, lines: [], terminal: { cp: 150 } };
  cache.put(key, a);
  cache.put(positionKey(f, 19), a);
  expect(cache.get(positionKey(f.slice(0, -1) + "45", 18))).toBe(a);
  cache.put(positionKey(f, 20), a);
  expect(cache.get(positionKey(f, 19))).toBeUndefined();
  expect(cache.get(key)).toBe(a);
  expect(positionKey(f.replace("0 1", "1 1"), 18)).not.toBe(key);
  expect(reviewDepth(f, 20, "auto")).toBe(18);
  expect(reviewDepth(f, 21, "auto")).toBe(19);
  expect(reviewDepth("4k3/8/8/8/8/8/8/4K3 w - - 0 44", 88, "auto")).toBe(18);
});
test("scratch pruning requires confirmation and keeps the mainline", async ({
  page,
}) => {
  await page.route("**/engine/*.js", (r) => r.abort());
  await page.goto("/review?demo=1");
  await expect(page.getByLabel("Auto depth")).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await page.getByText("Go deeper").click();
  await expect(page.getByLabel("Depth 20")).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  const moves = new Chess()
    .moves({ verbose: true })
    .filter((m) => m.san !== "e4")
    .slice(0, 16);
  for (const m of moves) {
    for (const s of [m.from, m.to])
      await page
        .locator('.board [data-square="' + s + '"]')
        .first()
        .click();
    await page.getByText("Return to mainline").click();
  }
  const prune = page.getByText("Prune scratch branches");
  page.once("dialog", (d) => d.dismiss());
  await prune.click();
  await expect(page.getByLabel("Review line").locator("option")).toHaveCount(
    17,
  );
  page.once("dialog", (d) => d.accept());
  await prune.click();
  await expect(page.getByLabel("Review line")).toHaveCount(0);
  await expect(page.locator(".moves button").first()).toContainText("e4");
});

test("a stopped search drains stale scores before reusing the worker", async ({
  page,
}) => {
  let starts = 0;
  await page.route("**/engine/*.js", (r) => {
    starts++;
    return r.fulfill({
      contentType: "application/javascript",
      body: `
 let pv=0,black=false;
 onmessage=({data})=>{
 if(data==="uci")postMessage("uciok");
 if(data==="isready")postMessage("readyok");
 if(data.startsWith("setoption"))pv=Number(data.split(" ").pop());
 if(data.startsWith("position"))black=data.includes(" b ");
 if(data.startsWith("go ")&&pv===1&&data.includes("movetime")){
 postMessage("info depth 10 multipv 1 score cp 20 pv "+(black?"e7e5":"e2e4"));
 postMessage("bestmove e2e4");
 }
 if(data.startsWith("go ")&&pv===3){
 if(!black) console.log("focused start");
 else{
 postMessage("info depth 18 multipv 1 score cp 72 pv e7e5");
 postMessage("bestmove e7e5");
 }
 }
 if(data==="stop"){
 postMessage("info depth 18 multipv 1 score cp 999 pv e2e4");
 setTimeout(()=>{console.log("drained");postMessage("bestmove e2e4")},60);
 }
 }
 `,
    });
  });
  const focused = page.waitForEvent(
    "console",
    (m) => m.text() === "focused start",
  );
  const drained = page.waitForEvent("console", (m) => m.text() === "drained");
  await page.goto("/review?demo=1");
  await focused;
  await page.getByLabel("Next", { exact: true }).click();
  await drained;
  await expect(page.locator(".eval")).toHaveText("-0.72");
  expect(starts).toBe(1);
});

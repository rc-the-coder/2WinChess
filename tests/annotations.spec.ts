import { test, expect } from "@playwright/test";
import { Chess } from "chess.js";
import { classify, type Analysis } from "../src/lib/ratings";

test("queen wins, equal trades and refuted sacrifices never earn Stunning", () => {
  const grade = (
    fen: string,
    san: string,
    reply: string,
    end = 200,
    gap = 200,
  ) => {
    const m = new Chess(fen).move(san);
    const side = m.color === "w" ? 1 : -1;
    const before: Analysis = {
      mock: false,
      lines: [
        { rank: 1, san: m.san, cp: 200 * side },
        { rank: 2, san: "", cp: (200 - gap) * side },
      ],
    };
    const after: Analysis = {
      mock: false,
      lines: [{ rank: 1, san: reply, cp: end * side }],
    };
    return classify(m, before, after);
  };
  const queen = "3qk3/8/8/6B1/8/8/8/4K3 w - - 0 6";
  expect(grade(queen, "Bxd8", "Kxd8")).toBe("8");
  expect(grade(queen, "Bxd8", "Kxd8", 200, 25)).toBe("8");
  expect(grade("4k3/8/8/8/6b1/8/8/3QK3 b - - 0 6", "Bxd1", "Kxd1")).toBe("8");
  expect(grade(queen.replace("3q", "3n"), "Bxd8", "Kxd8")).toBe("8");
  const sacrifice = "4k3/5p2/8/8/2B5/8/8/3QK3 w - - 0 1";
  expect(grade(sacrifice, "Bxf7+", "Kxf7")).toBe("8");
  expect(grade(sacrifice, "Bxf7+", "Kxf7", -210)).not.toBe("9");
  expect(grade(sacrifice, "Bxf7+", "Kd7")).toBe("8");
  expect(grade(sacrifice, "Bxf7+", "Kxf7 Qxd8")).not.toBe("9");
  const recovery = "3qk3/5p2/8/8/2B5/8/8/3QK3 w - - 0 1";
  expect(grade(recovery, "Bxf7+", "Kxf7 Qxd8")).toBe("9");
});
test("manual arrows and highlights clear independently of engine arrows", async ({
  page,
}) => {
  await page.route("**/engine/*.js", (r) =>
    r.fulfill({
      contentType: "application/javascript",
      body: `
 onmessage=({data})=>{
 if(data==='uci')postMessage('uciok')
 if(data==='isready')postMessage('readyok')
 if(data.startsWith('go ')){
 postMessage('info depth 18 multipv 1 score cp 42 pv e2e4')
 postMessage('bestmove e2e4')
 }
 }`,
    }),
  );
  await page.goto("/review?demo=1");
  const sq = (s: string) =>
    page.locator('.board [data-square="' + s + '"]').first();
  const arrow = (s: string) => page.locator('.board marker[id$="' + s + '"]');
  async function draw(a: string, b: string) {
    await sq(a).hover();
    await page.mouse.down({ button: "right" });
    await sq(b).hover();
    await page.mouse.up({ button: "right" });
  }
  const right = (s: string) => sq(s).click({ button: "right" });
  await expect(arrow("e2-e4")).toHaveCount(1);
  await draw("a2", "a6");
  await draw("g1", "f3");
  await expect(arrow("a2-a6")).toHaveCount(1);
  await expect(arrow("g1-f3")).toHaveCount(1);
  await right("b5");
  await expect(sq("b5").locator(".manualHighlight")).toHaveCount(1);
  await right("a4");
  await expect(arrow("a2-a6")).toHaveCount(0);
  await expect(arrow("g1-f3")).toHaveCount(1);
  await right("f3");
  await expect(arrow("g1-f3")).toHaveCount(0);
  await draw("b2", "b6");
  await expect(arrow("b2-b6")).toHaveCount(1);
  await sq("e7").click();
  await expect(page.locator(".manualHighlight")).toHaveCount(0);
  await expect(page.locator(".board marker")).toHaveCount(1);
  await expect(arrow("e2-e4")).toHaveCount(1);
  await expect(page.locator(".bubble")).toHaveCount(0);
  await draw("c1", "h6");
  await right("c5");
  await sq("a3").click();
  await expect(arrow("c1-h6")).toHaveCount(0);
  await expect(page.locator(".manualHighlight")).toHaveCount(0);
  await expect(arrow("e2-e4")).toHaveCount(1);
  await draw("h2", "h4");
  await sq("e2").click();
  await expect(arrow("h2-h4")).toHaveCount(0);
  await expect(sq("e4").locator(".bubble")).toBeVisible();
  await expect(arrow("e2-e4")).toHaveCount(1);
});

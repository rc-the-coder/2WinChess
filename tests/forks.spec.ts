import { test, expect } from "@playwright/test";
import { Chess } from "chess.js";
import { arrowModes, defaults, reviewArrows } from "../src/lib/arrows";
import { exchangeDelta } from "../src/lib/forks";

const modes = { ...defaults, best: false, fork: true };
const twoGood = "4b3/3n3k/8/8/r2Q4/8/1b6/6K1 w - - 0 1";
const oneGood = "4b3/3n3k/8/8/r2Q4/8/8/6K1 w - - 0 1";
function edges(fen: string) {
  return reviewArrows(fen, modes)
    .map((a) => a.startSquare + a.endSquare)
    .sort();
}
test("a queen cannot count a defended knight as its second target", () => {
  expect(exchangeDelta(new Chess(oneGood).move("Qxd7"))).toBe(-6);
  expect(edges(oneGood)).toEqual([]);
  expect(edges(twoGood)).toEqual(["d4a4", "d4b2"]);
});
test("profitable captures survive defense and pinned recaptures are illegal", () => {
  const knights = "7k/p5p1/1r3r2/3N4/8/8/8/6K1 w - - 0 1";
  expect(exchangeDelta(new Chess(knights).move("Nxb6"))).toBe(2);
  expect(edges(knights)).toEqual(["d5b6", "d5f6"]);
  const pin = "4k3/4p3/3n4/8/r2Q4/8/8/4R1K1 w - - 0 1";
  expect(exchangeDelta(new Chess(pin).move("Qxd6"))).toBe(3);
  expect(edges(pin)).toEqual(["d4a4", "d4d6"]);
});
test("primary arrows own their destinations, including across different origins", () => {
  const fen = "4b3/3n3k/8/8/r2Q4/8/1b6/R5K1 w - - 0 1";
  const list = reviewArrows(fen, { ...modes, best: true }, "Rxa4");
  expect(list.filter((a) => a.endSquare === "a4")).toEqual([
    { startSquare: "a1", endSquare: "a4", color: arrowModes.best.color },
  ]);
  expect(
    list.some((a) => a.endSquare === "b2" && a.color === arrowModes.fork.color),
  ).toBe(true);
  const mate = reviewArrows("3n2k1/5ppp/8/8/8/8/5PPP/b2R2K1 w - - 0 1", {
    ...modes,
    mate: true,
  });
  expect(mate.filter((a) => a.endSquare === "d8").map((a) => a.color)).toEqual([
    arrowModes.mate.color,
  ]);
  expect(
    mate.some((a) => a.endSquare === "a1" && a.color === arrowModes.fork.color),
  ).toBe(true);
});
test("only a safe fork setup draws one connector per target", () => {
  const safe = "r3k3/8/8/3N4/8/8/8/4K3 w - - 0 1";
  expect(edges(safe)).toEqual(["c7a8", "c7e8", "d5c7"]);
  const hanging = "r3k3/8/2r5/3N4/8/8/8/4K3 w - - 0 1";
  expect(edges(hanging)).not.toContain("d5c7");
});
test("the engine can veto a superficially winning capture or verify a forcing mate", () => {
  const lines = [
    { rank: 1, san: "Qxa4", cp: 250 },
    { rank: 2, san: "Qxb2", cp: 195 },
  ];
  expect(
    reviewArrows(twoGood, modes, undefined, { mock: false, lines }).some(
      (a) => a.startSquare === "d4" && a.endSquare === "b2",
    ),
  ).toBe(false);
  expect(
    reviewArrows(twoGood, modes, undefined, { mock: true, lines }),
  ).toHaveLength(2);
  const winning = [
    { rank: 1, san: "Qxd7+", mateIn: 3 },
    { rank: 2, san: "Qxa4", mateIn: 4 },
  ];
  expect(
    reviewArrows(oneGood, modes, undefined, { mock: false, lines: winning })
      .map((a) => a.endSquare)
      .sort(),
  ).toEqual(["a4", "d7"]);
});
test("review draws only filtered fork markers and keeps primary colors", async ({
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
 postMessage('info depth 18 multipv 1 score cp 200 pv d4a4')
 postMessage('bestmove d4a4')
 }
 }`,
    }),
  );
  await page.goto("/review");
  await page.getByText("Import PGN").click();
  await page
    .locator("textarea")
    .fill('[SetUp "1"]\n[FEN "' + twoGood + '"]\n\n1. Qxa4 *');
  await page.getByText("Import & review").click();
  await page.getByLabel("Fork arrows").click();
  await expect(
    page.locator('.board marker[id$="d4-a4"] polygon'),
  ).toHaveAttribute("fill", arrowModes.best.color);
  await expect(
    page.locator('.board marker[id$="d4-b2"] polygon'),
  ).toHaveAttribute("fill", arrowModes.fork.color);
  await expect(page.locator(".board marker")).toHaveCount(2);
  await page.getByLabel("Fork arrows").click();
  await expect(page.locator(".board marker")).toHaveCount(1);
});

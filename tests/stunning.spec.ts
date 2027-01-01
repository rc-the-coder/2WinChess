import { test, expect } from "@playwright/test";
import { Chess } from "chess.js";
import { AnalysisCache, positionKey } from "../src/lib/analysis-cache";
import { classifyMove, classify, type Analysis } from "../src/lib/ratings";
function line(san: string, cp: number): Analysis {
  return { mock: false, lines: [{ rank: 1, san, cp }] };
}
const fen = "5nkn/R7/8/8/8/8/5q2/7K w - - 0 1";
test("stalemate saves work for either mover and a drawn top line needs losing alternatives", () => {
  for (const position of [fen, "7k/5Q2/8/8/8/8/r7/5NKN b - - 0 1"]) {
    const c = new Chess(position),
      side = c.turn() === "w" ? 1 : -1;
    const m = c.move(side === 1 ? "Rg7+" : "Rg2+");
    const [reply] = c.moves();
    expect(c.moves()).toHaveLength(1);
    c.move(reply);
    expect(c.isStalemate()).toBe(true);
    const after = line(reply, 0);
    expect(classify(m, line(m.san, -600 * side), after)).toBe("9");
    const equal = line(m.san, 0);
    expect(classify(m, equal, after)).not.toBe("9");
    expect(classify(m, line(m.san, 500 * side), after)).not.toBe("9");
    equal.lines.push({
      rank: 2,
      cp: -600 * side,
      san: side === 1 ? "Ra8" : "Ra1",
    });
    expect(classify(m, equal, after)).toBe("9");
  }
});
test("a voluntary stalemate trap needs a verified defensive line", () => {
  const m = new Chess(fen.replace("5nkn", "5nk1")).move("Rg7+");
  const losing = line(m.san, -500);
  expect(classify(m, losing, line("Kxg7", 0))).toBe("9");
  expect(classify(m, losing, line("Kh8", -800))).not.toBe("9");
  expect(classify(m, losing, line("Kh8", 0))).not.toBe("9");
  expect(classify(m, line("Ra8", 0), line("Kxg7", 0))).not.toBe("9");
});

test("rule 1: legal acceptance and a net pawn gain, independent of score and branch", () => {
  for (const [fen, san, pv, side] of [
    ["3n4/6pk/5p2/3N4/8/8/6PP/3R2K1 w - - 0 1", "Nxf6+", "gxf6 Rxd8", 1],
    ["3r2k1/6pp/8/8/3n4/5P2/6PK/3N4 b - - 0 1", "Nxf3+", "gxf3 Rxd1", -1],
  ] as const) {
    const m = new Chess(fen).move(san);
    const cache = new AnalysisCache();
    const before = line(san, side * 1200);
    before.bestMoveUci = m.lan;
    before.lines.push({
      rank: 2,
      cp: side * 1200,
      san: side === 1 ? "Nb6" : "Nb3",
    });
    cache.put(positionKey(m.before, 18), before);
    cache.put(positionKey(m.after, 18), line(pv, side * 1200));
    for (const id of ["main", "variation:3"])
      expect(cache.record(m, id, 18, false)).toMatchObject({
        rating: "7",
        stunningCandidate: 1,
        variationId: id,
      });
    expect(classify(m, before, line(pv + " Kh9", 0))).not.toBe("9");
  }
});
test("rule 2: forced capture permits mate", () => {
  const m = new Chess("2kr4/1p1n4/8/8/5B2/5Q2/4B3/6K1 w - - 0 1").move("Qc6+");
  expect(
    classifyMove(m, line(m.san, 0), {
      mock: false,
      lines: [{ rank: 1, san: "bxc6 Ba6#", mateIn: 1 }],
    }),
  ).toEqual({ rating: "9", stunningReason: 2 });
});
test("rule 3: prove the draw instead of inferring a fortress from zero", () => {
  for (const [bishop, draw] of [
    ["5b2", true],
    ["2b5", false],
  ] as const) {
    const m = new Chess(bishop + "/8/8/8/8/5k1p/R7/7K w - - 0 1").move("Rf2+");
    const result = classifyMove(m, line(m.san, -300), line("Kxf2", 0));
    expect(result.stunningReason).toBe(draw ? 3 : undefined);
  }
});
test("rule 4: promotion has to pay back the offer", () => {
  const m = new Chess("8/4P3/8/8/8/5k2/R7/7K w - - 0 1").move("Rf2+");
  expect(classifyMove(m, line(m.san, 10), line("Kxf2 e8=Q", 10))).toEqual({
    rating: "9",
    stunningReason: 4,
  });
  expect(classify(m, line(m.san, 10), line("Kxf2 e8=R", 10))).not.toBe("9");
});
test("a routine check leading to forced mate is not a sacrifice", () => {
  const m = new Chess("4r2k/pp4pp/2p5/4N3/2Q5/1P6/P5PP/5RK1 w - - 0 1").move(
    "Nf7+",
  );
  expect(
    classifyMove(m, line(m.san, 40), {
      mock: false,
      lines: [{ rank: 1, san: "Kg8 Nh6+ Kh8 Qg8+ Rxg8", mateIn: 3 }],
    }),
  ).toEqual({ rating: "7" });
});
test("an unsupported hang, attack, or temporary gain never upgrades Best", () => {
  const m = new Chess("3nr3/6pk/5p2/3N4/8/8/6PP/3R2K1 w - - 0 1").move("Nxf6+");
  for (const pv of ["gxf6", "gxf6 Rd7+", "gxf6 Rxd8", "gxf6 Rxd8 Rxd8"])
    expect(classifyMove(m, line(m.san, 700), line(pv, 700))).toEqual({
      rating: "7",
    });
});

test("rule 3: replay the full repetition beyond the five-ply preview", () => {
  const c = new Chess("1q6/8/8/8/8/7Q/R7/K5k1 w - - 0 1");
  const m = c.move("Rf2");
  const pv = "Kxf2 Qh2+ Kf3 Qh3+ Kf2 Qh2+ Kf3 Qh3+ Kf2"
    .split(" ")
    .map((s) => c.move(s).lan);
  const after = line("Kxf2 Qh2+ Kf3 Qh3+ Kf2", 0);
  expect(
    classifyMove(m, line(m.san, -200), after).stunningReason,
  ).toBeUndefined();
  after.lines[0].pv = pv;
  expect(classifyMove(m, line(m.san, -200), after).stunningReason).toBe(3);
});
test("declined offer ignores the secondary acceptance", () => {
  const m = new Chess("3n4/6pk/5p2/3N4/8/8/6PP/3R2K1 w - - 0 1").move("Nxf6+");
  const after = line("Kh8", 10);
  after.lines.push({ rank: 2, san: "gxf6 Rxd8", cp: 110 });
  expect(
    classifyMove(m, line(m.san, 10), after).stunningReason,
  ).toBeUndefined();
  expect(after.lines[0].san).toBe("Kh8");
});

test("a verified declined sacrifice earns Stunning without changing the main PV", async ({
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
 if(!data.startsWith("go "))return;
 const depth=data.split(" ")[2];
 const take=data.includes("searchmoves g7f6");
 const pv=black?(take?"g7f6 d1d8":"h7h8"):"d5f6 h7h8";
 const cp=black?(take?-650:-123):123;
 postMessage("info depth "+depth+" multipv 1 score cp "+cp+" pv "+pv);
 postMessage("bestmove "+pv.split(" ")[0]);
}
`,
    }),
  );
  await page.goto("/review");
  await page.getByText("Import PGN").click();
  await page
    .locator("textarea")
    .fill(
      '[SetUp "1"]\n[FEN "3n4/6pk/5p2/3N4/8/8/6PP/3R2K1 w - - 0 1"]\n\n1. Nxf6+ *',
    );
  await page.getByText("Import & review").click();
  await expect(page.locator(".moves .rating")).toHaveAttribute(
    "title",
    "Stunning",
  );
  await page.getByLabel("Next", { exact: true }).click();
  await expect(page.locator(".eval span")).toHaveText("+1.23");
  await expect(page.locator(".review article")).toContainText("Kh8");
  await expect(page.locator(".moves .rating")).toHaveAttribute(
    "title",
    "Stunning",
  );
});

test("7. Bxe5 wins a defended rook in a routine trade", () => {
  const board = new Chess("6k1/8/3p4/4r3/8/8/1B6/6K1 w - - 0 7");
  const m = board.move("Bxe5");
  board.move("dxe5");
  expect(classify(m, line(m.san, 200), line("dxe5", 200))).not.toBe("9");
});
test("winning a net pawn by sacrificing a knight qualifies while still losing", () => {
  const m = new Chess("3n4/6pk/5p2/3N4/8/q7/6PP/3R2K1 w - - 0 1").move("Nxf6+");
  expect(classifyMove(m, line(m.san, -650), line("gxf6 Rxd8", -530))).toEqual({
    rating: "9",
    stunningReason: 1,
  });
});
test("a slight disadvantage cannot produce a stalemate swindle", () => {
  const m = new Chess(fen).move("Rg7+");
  expect(classify(m, line(m.san, -20), line("Kxg7", 0))).not.toBe("9");
});

test("Re3+ loses no material and cannot earn a diamond even with M3", () => {
  const board = new Chess("8/5pkp/p5p1/4r3/5r2/1K6/8/8 b - - 0 1");
  const m = board.move("Re3+");
  board.move("Kc2");
  const after = { mock: false, lines: [{ rank: 1, san: "Kc2", mateIn: -3 }] };
  expect(classify(m, line(m.san, -800), after)).toBe("7");
});
test("Bb5+ deflects the pawn and uncovers Qxd4 while preserving the advantage", () => {
  const m = new Chess(
    "rnb1k2r/1pp2p1p/p3p1p1/8/3q1B2/3B4/PPP2PPP/R2QK2R w KQkq - 0 1",
  ).move("Bb5+");
  const after = line("axb5 Qxd4", 725);
  after.lines[0].pv =
    "a6b5 d1d4 h8g8 f4c7 b8c6 d4d2 e6e5 f2f3 c8e6 e1g1 f7f6 f1f2 e8f7 d2e1 g8c8 c7b6".split(
      " ",
    );
  expect(classifyMove(m, line(m.san, 729), after)).toEqual({
    rating: "9",
    stunningReason: 1,
  });
  expect(classify(m, line(m.san, 729), line("axb5 Qxd4", 400))).not.toBe("9");
});
test("ignoring an existing attack qualifies when the best reply takes and loses a queen", () => {
  const m = new Chess("3q2k1/8/8/8/1p6/2N5/3B4/3R2K1 w - - 0 1").move("Bh6");
  expect(classify(m, line(m.san, 100), line("bxc3 Rxd8+", 100))).toBe("9");
});

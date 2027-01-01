import { test, expect } from "@playwright/test";
import { Chess } from "chess.js";
import { AnalysisCache, positionKey } from "../src/lib/analysis-cache";
import { verifyStunning } from "../src/lib/verify-stunning";
import type { Stockfish } from "../src/lib/stockfish";

const knight = new Chess("3n4/6pk/5p2/3N4/8/8/6PP/3R2K1 w - - 0 1").move(
  "Nxf6+",
);
function response(pv: string[], depth = 20, cp = 100) {
  return { mock: false, lines: [{ rank: 1, depth, pv, cp }] };
}
test("equal or profitable immediate recapture cannot finalize a shallow diamond", async () => {
  const game = new Chess("6Q1/7p/7k/8/3q4/3B2K1/8/5R2 b - - 0 34");
  game.move("Qe5+");
  const m = game.move("Rf4");
  const cache = new AnalysisCache();
  const proof = await verifyStunning(
    {
      analyze: async (fen) =>
        response(fen === m.before ? [m.lan] : ["e5f4", "g3f4"]),
    },
    m,
    () => true,
  );
  expect(proof).toBeDefined();
  cache.put(positionKey(m.before, 10), { ...proof!.before, depth: 10 });
  cache.put(positionKey(m.after, 10), { ...proof!.after, depth: 10 });
  expect(cache.record(m, "main", 10, false)).toMatchObject({
    rating: "8",
  });
  cache.commitVerification(m, proof!);
  expect(cache.record(m, "other", 18, false)).toMatchObject({
    rating: "8",
    ratingDepth: 20,
  });
  expect(
    cache.record(m, "other", 18, false)?.stunningCandidate,
  ).toBeUndefined();
});
test("verified discovery reused across branches only for that move", async () => {
  const cache = new AnalysisCache();
  const engine: Pick<Stockfish, "analyze"> = {
    analyze: async (fen, opts) => {
      expect(opts?.depth).toBe(20);
      expect(opts?.timeoutMs).toBeLessThanOrEqual(12000);
      return response(
        fen === knight.before ? [knight.lan] : ["g7f6", "d1d8"],
        20,
        1200,
      );
    },
  };
  const proof = await verifyStunning(engine, knight, () => true);
  cache.commitVerification(knight, proof!);
  for (const id of ["main", "branch"])
    expect(cache.record(knight, id, 10, false)).toMatchObject({
      rating: "9",
      ratingDepth: 20,
      stunningReason: 1,
    });
  expect(
    cache.verification(new Chess(knight.before).move("Nb6")),
  ).toBeUndefined();
});
test("stale, expired and shallow secondary searches cannot publish", async () => {
  let active = true,
    calls = 0;
  const engine = {
    analyze: async () => {
      calls++;
      active = false;
      return response([knight.lan]);
    },
  };
  expect(await verifyStunning(engine, knight, () => active)).toBeUndefined();
  expect(await verifyStunning(engine, knight, () => true, 0)).toBeUndefined();
  expect(calls).toBe(1);
  expect(
    await verifyStunning(
      { analyze: async () => response([knight.lan], 19) },
      knight,
      () => true,
    ),
  ).toBeUndefined();
});
test("changed best move replaces the provisional rating and arrow", async () => {
  const cache = new AnalysisCache();
  const proof = await verifyStunning(
    {
      analyze: async (fen) =>
        response(fen === knight.before ? ["d5b6"] : ["h7h8"]),
    },
    knight,
    () => true,
  );
  cache.commitVerification(knight, proof!);
  expect(cache.record(knight, "main", 18, false)).toMatchObject({
    rating: "6",
    bestMoveUci: "d5b6",
    ratingDepth: 20,
  });
});

test("declining a winning exchange cannot turn the secondary capture line into a sacrifice", async () => {
  const board = new Chess("6Q1/7p/7k/8/3q4/3B2K1/8/5R2 b - - 0 34");
  board.move("Qe5+");
  const m = board.move("Rf4");
  const cache = new AnalysisCache();
  const proof = await verifyStunning(
    {
      analyze: async (fen) => response(fen === m.before ? [m.lan] : ["e5f6"]),
    },
    m,
    () => true,
  );
  cache.commitVerification(m, proof!);
  expect(cache.record(m, "main", 18, false)?.rating).toBe("8");
});
test("a restricted search that ignores its requested capture fails closed", async () => {
  const cache = new AnalysisCache();
  const proof = await verifyStunning(
    {
      analyze: async (fen) =>
        response(fen === knight.before ? [knight.lan] : ["h7h8"], 20, 1200),
    },
    knight,
    () => true,
  );
  expect(proof).toBeUndefined();
  expect(cache.verification(knight)).toBeUndefined();
});

test("a fifth-choice sacrifice can win a diamond while preserving the best arrow and defence", async () => {
  for (const [rank, loss, earned] of [
    [5, 24, true],
    [2, 10, true],
    [6, 20, false],
    [5, 55, false],
    [4, 150, false],
  ] as const) {
    const cache = new AnalysisCache();
    const choices = ["d5b6", "d5c7", "d5e7", "d5f4", "d5e3"];
    choices.splice(rank - 1, 0, knight.lan);
    const engine: Pick<Stockfish, "analyze"> = {
      analyze: async (fen, opts) => {
        if (fen === knight.before) {
          expect(opts?.multipv).toBe(5);
          return {
            mock: false,
            lines: choices
              .slice(0, 5)
              .map((uci, i) => ({
                depth: 20,
                rank: i + 1,
                pv: [uci],
                cp: 100 - (i >= rank - 1 ? loss : i),
              })),
          };
        }
        if (opts?.searchMoves) {
          expect(opts.searchMoves).toEqual(["g7f6"]);
          return response(["g7f6", "d1d8"], 20, 310);
        }
        return response(["h7h8"], 20, 95);
      },
    };
    const proof = await verifyStunning(
      engine,
      knight,
      () => true,
      12000,
      undefined,
      true,
    );
    expect(proof?.after.bestMoveUci).toBe("h7h8");
    cache.commitVerification(knight, proof!);
    const record = cache.record(knight, "branch", 18, false);
    expect(record?.bestMoveUci).toBe("d5b6");
    expect(record?.rating === "9").toBe(earned);
    expect(record?.evalAfter.cp).toBe(95);
  }
});
test("the fast single PV schedules a near-best declined sacrifice for ranking", () => {
  const cache = new AnalysisCache();
  cache.put(positionKey(knight.before, 10), {
    mock: false,
    depth: 10,
    bestMoveUci: "d5b6",
    lines: [{ rank: 1, san: "Nb6", cp: 100 }],
  });
  cache.put(positionKey(knight.after, 10), {
    mock: false,
    depth: 10,
    bestMoveUci: "h7h8",
    lines: [{ rank: 1, san: "Kh8", cp: 92 }],
  });
  expect(cache.record(knight, "main", 10, false)).toMatchObject({
    rating: "6",
    probeOffer: true,
  });
});

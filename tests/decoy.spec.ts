import { test, expect } from "@playwright/test";
import { Chess } from "chess.js";
import { classify, type Analysis } from "../src/lib/ratings";
import { AnalysisCache, positionKey } from "../src/lib/analysis-cache";

const fen = "r5k1/p3qppp/8/3n4/8/5N2/4Q1PP/4R2K w - - 0 1";
const game = new Chess(fen);
const setup = game.move("Ng5", { strict: true });
const capture = game.move("Qxg5", { strict: true });
const queen = game.move("Qe8+", { strict: true });
const forced = game.moves();
game.move("Rxe8", { strict: true });
const payoff = game.move("Rxe8#", { strict: true });

// Fixed White-POV MultiPV scores keep the test independent of WASM timing.
const before: Analysis = {
  depth: 19,
  mock: false,
  bestMoveUci: setup.lan,
  lines: [{ rank: 1, san: "Ng5 Qxe2", cp: 170 }],
};
const natural = { rank: 2, san: "Qxg5 Qe8+ Rxe8 Rxe8#", mateIn: 2 };
const after: Analysis = {
  depth: 19,
  mock: false,
  bestMoveUci: "e7e2",
  lines: [{ rank: 1, san: "Qxe2 Rxe2", cp: 165 }, natural],
};

test("Ng5 cannot earn a diamond from a second-choice capture or M1 payoff", () => {
  expect(setup.captured).toBeUndefined();
  expect(capture.to).toBe(setup.to);
  expect(forced).toEqual(["Rxe8"]);
  expect(game.isCheckmate()).toBe(true);
  const cache = new AnalysisCache();
  cache.put(positionKey(fen, 19), before);
  cache.put(positionKey(setup.after, 19), {
    ...after,
    lines: after.lines.slice(0, 1),
  });
  expect(cache.record(setup, "main", 19, false)?.rating).toBe("7");
  cache.put(positionKey(setup.after, 19), after);
  expect(
    cache.record(setup, "main", 19, false)?.stunningCandidate,
  ).toBeUndefined();
  const finish: Analysis = {
    mock: false,
    depth: 19,
    bestMoveUci: payoff.lan,
    lines: [{ rank: 1, san: payoff.san, mateIn: 1 }],
  };
  expect(
    classify(payoff, finish, {
      mock: false,
      terminal: { mateIn: 0 },
      lines: [],
    }),
  ).toBe("7");
  expect(queen.san).toBe("Qe8+");
});
test("a near-best move and an attack without acceptance do not qualify", () => {
  const attack = {
    ...after,
    lines: [after.lines[0], { ...natural, san: "Qf6 Qe8+ Rxe8 Rxe8#" }],
  };
  const alternative = (cp: number): Analysis => ({
    ...before,
    bestMoveUci: "e2e7",
    lines: [
      { rank: 1, cp, san: "Qxe7" },
      { rank: 2, cp: 170, san: "Ng5" },
    ],
  });
  expect(classify(setup, alternative(185), attack)).not.toBe("9");
  expect(classify(setup, alternative(230), attack)).not.toBe("9");
  expect(
    classify(setup, before, {
      ...after,
      lines: [after.lines[0], { ...natural, san: "Qf6 Qe8+ Rxe8 Rxe7" }],
    }),
  ).not.toBe("9");
  expect(
    classify(setup, before, {
      ...after,
      lines: [
        { rank: 1, san: "Qxe2", cp: -200 },
        { ...natural, san: "Qf6 Qe8+ Rxe8 Rxe8#" },
      ],
    }),
  ).not.toBe("9");
});
test("a score swing alone is insufficient and slower mates remain penalized", () => {
  const reply = (cp: number): Analysis => ({
    ...after,
    lines: [after.lines[0], { rank: 2, cp, san: "Qxg5 Qe8+" }],
  });
  expect(classify(setup, before, reply(800))).toBe("7");
  expect(classify(setup, before, reply(200))).toBe("7");
  const mating: Analysis = {
    ...after,
    bestMoveUci: capture.lan,
    lines: [{ ...natural, rank: 1 }],
  };
  const start = (mateIn: number): Analysis => ({
    ...before,
    lines: [{ rank: 1, san: "Ng5", mateIn }],
  });
  expect(classify(setup, before, mating)).toBe("9");
  expect(classify(setup, start(3), mating)).toBe("9");
  expect(classify(setup, start(2), mating)).toBe("3");
});

test("34...Qe5+ 35.Rf4 wins the queen if taken and mates if declined", () => {
  const board = new Chess("6Q1/7p/7k/8/3q4/3B2K1/8/5R2 b - - 0 34");
  board.move("Qe5+", { strict: true });
  expect(board.inCheck()).toBe(true);
  const block = board.move("Rf4", { strict: true });
  expect(board.inCheck()).toBe(false);
  const reply = board.move("Qf6", { strict: true });
  expect(board.attackers("f4", "b")).toContain(reply.to);
  board.move("Qxh7+", { strict: true });
  expect(board.moves()).toEqual(["Kg5"]);
  board.move("Kg5", { strict: true });
  board.move("Qh4#", { strict: true });
  expect(board.isCheckmate()).toBe(true);
  const prior: Analysis = {
    mock: false,
    depth: 19,
    bestMoveUci: block.lan,
    lines: [{ rank: 1, san: "Rf4", mateIn: 3 }],
  };
  const cache = new AnalysisCache();
  cache.put(positionKey(block.before, 19), prior);
  cache.put(positionKey(block.after, 19), {
    mock: false,
    depth: 19,
    bestMoveUci: reply.lan,
    lines: [
      { rank: 1, san: "Qf6 Qxh7+ Kg5 Qh4#", mateIn: 2 },
      { rank: 2, san: "Qxf4+ Kxf4", cp: 1050 },
    ],
  });
  expect(
    cache.record(block, "main", 19, false)?.stunningCandidate,
  ).toBeUndefined();
  // A cut-off capture or an immediate recovery is not a proven sacrifice.

  const winning = (san: string): Analysis => ({
    mock: false,
    lines: [
      { rank: 1, san, cp: 700 },
      { rank: 2, san: "Kh3", cp: 0 },
    ],
  });
  for (const san of ["Qxf4+", "Qxf4+ Kh3"]) {
    expect(classify(block, winning("Rf4"), winning(san))).toBe("8");
  }
  // Acceptance followed by winning the queen gains material.
  expect(classify(block, winning("Rf4"), winning("Qxf4+ Kxf4"))).toBe("8");
});
test("side-line mates and checks without acceptance cannot qualify", () => {
  for (const san of [natural.san, "Qf6 Qe8+ Rxe8 Rxe8#"]) {
    const alreadyWon = {
      ...before,
      lines: [{ rank: 1, san: "Ng5", cp: 1000 }],
    };
    const continuation = {
      ...after,
      lines: [
        { rank: 1, san: "Qxe2 Rxe2", cp: 1000 },
        { ...natural, san },
      ],
    };
    expect(classify(setup, alreadyWon, continuation)).toBe("7");
  }
  const forced = { ...before, lines: [{ rank: 1, san: "Ng5", mateIn: 3 }] };
  const attack = {
    ...after,
    lines: [{ rank: 1, san: "Qf6 Qe8+ Rxe8 Rxe8#", mateIn: 2 }, natural],
  };
  expect(classify(setup, forced, attack)).toBe("7");
});

test("high evaluations do not justify using weaker replies", () => {
  for (const cp of [420, 650, 1200]) {
    const high = {
      ...before,
      lines: [
        { rank: 1, san: "Ng5", cp },
        { rank: 2, san: "Qxe7", cp: cp - 10 },
      ],
    };
    const response = { ...after, lines: [{ ...after.lines[0], cp }, natural] };
    expect(classify(setup, high, response)).toBe("7");
  }
});

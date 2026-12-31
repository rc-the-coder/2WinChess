import { Chess } from "chess.js";
import assert from "node:assert/strict";
import { puzzles } from "../src/lib/puzzles.ts";
const seen = new Set();
let rating = 0;
for (const p of puzzles) {
  const c = new Chess(p.fen);
  assert(!seen.has(p.id) && p.rating >= rating, p.id);
  seen.add(p.id);
  rating = p.rating;
  const line = [p.solution, ...(p.continuation ?? [])];
  assert(line.length % 2 === 1, p.id);
  const enemy = c.turn() === "w" ? "b" : "w";
  const king = c.findPiece({ type: "k", color: enemy })[0];
  assert(king && !c.isAttacked(king, c.turn()), p.id);
  for (const [i, san] of line.entries()) {
    if (i % 2 === 1 && p.theme === "Checkmate")
      assert.deepEqual(c.moves(), [san], p.id);
    assert(!c.isGameOver(), p.id + " premature ending");
    const move = c.move(san, { strict: true });
    assert.equal(move.san, san, p.id);
    if (move.promotion) {
      assert.equal(move.piece, "p");
      assert.equal(move.from[1], move.color === "w" ? "7" : "2");
      assert.equal(move.to[1], move.color === "w" ? "8" : "1");
    }
  }
  if (p.theme === "Underpromotion") assert(/=[NRB]/.test(p.solution));
  if (p.theme === "Checkmate") assert(c.isCheckmate(), p.id);
  else {
    assert(!c.isDraw(), p.id);
    assert.equal(c.history({ verbose: true }).at(-1).captured, "q", p.id);
  }
}
console.log("Validated", seen.size, "puzzle lines");

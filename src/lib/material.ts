import { Chess, type Move } from "chess.js";

export const points = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };
export function materialGain(move: Move) {
  return (
    (move.captured ? points[move.captured] : 0) +
    (move.promotion ? points[move.promotion] - points.p : 0)
  );
}

// Either side may decline the next exchange. Rebuilding legal captures after
// each take accounts for pins, king safety, promotions and newly opened lines.
function exchange(move: Move, budget: { left: number }): number {
  if (move.san.endsWith("#")) return Infinity;
  if (--budget.left < 0) return NaN;
  const board = new Chess(move.after);
  let reply = 0;
  for (const square of board.attackers(move.to)) {
    for (const take of board.moves({ square, verbose: true })) {
      if (take.to !== move.to || !take.captured) continue;
      reply = Math.max(reply, exchange(take, budget));
      if (Number.isNaN(reply)) return NaN;
    }
  }
  return materialGain(move) - reply;
}

export function exchangeDelta(move: Move) {
  // Fail closed in unusually dense positions instead of blocking the board.
  return exchange(move, { left: 64 });
}

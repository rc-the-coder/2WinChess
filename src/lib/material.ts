import type { Move } from "chess.js";

export const points = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };
export function materialGain(move: Move) {
  return (
    (move.captured ? points[move.captured] : 0) +
    (move.promotion ? points[move.promotion] - points.p : 0)
  );
}

import type { Evaluation, SearchLimit } from "./stockfish";
import type { ReviewMove } from "../types/chess";
export type Analysis = {
  mock: boolean;
  terminal?: Evaluation;
  limit?: SearchLimit;
  lines: (Evaluation & { rank: number; san: string })[];
};
export const labels = {
  "9": "Stunning",
  "8": "Critical",
  "2b": "Miss",
  "7": "Best",
  "6": "Excellent",
  "5": "Solid",
  "4": "Opening",
  "3": "Inaccuracy",
  "2": "Mistake",
  "1": "Awful",
};
export type Rating = keyof typeof labels;
export function score(a?: Analysis) {
  return a?.mock ? undefined : (a?.terminal ?? a?.lines[0]);
}
function value(e: Evaluation) {
  if (e.mateIn === undefined) return e.cp ?? 0;
  return (
    (e.mateIn < 0 || Object.is(e.mateIn, -0) ? -1 : 1) *
    (100000 - Math.abs(e.mateIn))
  );
}
export function classify(
  m: ReviewMove,
  before?: Analysis,
  after?: Analysis,
  book = false,
): Rating | undefined {
  const a = score(before),
    b = score(after);
  if (m.classification === "miss") return "2b";
  if (!a || !b) return book ? "4" : undefined;
  const side = m.before.split(" ")[1] === "w" ? 1 : -1;
  const start = value(a) * side,
    end = value(b) * side;
  const best = before?.lines[0]?.san.split(" ")[0] === m.san;
  if (
    a.mateIn !== undefined &&
    start > 0 &&
    (b.mateIn === undefined || end < 0)
  )
    return "2b";
  if (
    b.mateIn !== undefined &&
    end < 0 &&
    (a.mateIn === undefined || start > 0)
  )
    return "1";
  if (b.mateIn !== undefined && end > 0) return best ? "7" : "6";
  if (book) return "4";
  const loss = start - end;
  if (best) {
    const second = before?.lines[1];
    const only = second && start - value(second) * side >= 150;
    if (
      only &&
      start >= 0 &&
      /^[QRBN]/.test(m.san) &&
      after?.lines[0]?.san.split(" ")[0].includes("x" + m.to)
    )
      return "9";
    return only ? "8" : "7";
  }
  if (start >= 180 && end < 60 && loss >= 150) return "2b";
  if (loss >= 250) return "1";
  if (loss >= 120) return "2";
  if (loss >= 55) return "3";
  return loss <= 20 ? "6" : "5";
}

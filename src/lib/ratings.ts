import { stunningReason, type StunningReason } from "./stunning";
import type { Evaluation, SearchLimit } from "./stockfish";
import type { ReviewMove } from "../types/chess";
import { Chess } from "chess.js";
import { materialGain, points } from "./material";
export type Analysis = {
  mock: boolean;
  depth?: number;
  bestMoveUci?: string;
  terminal?: Evaluation;
  offer?: Analysis["lines"][number];
  limit?: SearchLimit;
  lines: (Evaluation & { rank: number; san: string; pv?: readonly string[] })[];
};
export const labels = {
  forced: "Forced",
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
export const ratingName = (rating: Rating) =>
  rating === "9" ? "Stunning!" : labels[rating];
const forcedByMove = new WeakMap<ReviewMove, boolean>();
export function isForced(move: ReviewMove) {
  const cached = forcedByMove.get(move);
  if (cached !== undefined) return cached;
  const legalMoves = new Chess(move.before).moves();
  const forced = legalMoves.length === 1;
  forcedByMove.set(move, forced);
  return forced;
}
export function retryRating(r?: Rating) {
  return r === "2b" || r === "1" || r === "2";
}
export function savedRating(move: ReviewMove): Rating | undefined {
  if (isForced(move)) return "forced";
  const name = String(move.classification ?? "")
    .trim()
    .toLowerCase();
  if (!name) return;
  const legacy: Record<string, Rating> = {
    great: "8",
    good: "5",
    book: "4",
    blunder: "1",
  };
  if (Object.hasOwn(legacy, name)) return legacy[name];
  return (Object.keys(labels) as Rating[]).find(
    (key) =>
      key !== "9" && (key === name || labels[key].toLowerCase() === name),
  );
}
export const inaccuracyCp = 55;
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

// A non-king, non-capturing legal evasion must block a sliding check.
function interposes(m: ReviewMove) {
  return (
    !m.san.startsWith("K") &&
    !m.san.includes("x") &&
    new Chess(m.before).inCheck()
  );
}

function conversion(m: ReviewMove) {
  const move = new Chess(m.before).move(m.san);
  return materialGain(move) - points[move.piece] >= 2;
}
export function playedUci(m: ReviewMove) {
  if (m.from && m.to)
    return m.from + m.to + (m.san.match(/=([QRBN])/)?.[1].toLowerCase() ?? "");
  return new Chess(m.before).move(m.san).lan;
}
// Scores here have already been oriented to the mover. Mate saturates the curve.
function winChance(cp: number) {
  return 1 / (1 + Math.exp(-cp / 250));
}
export function ordinaryRating(
  m: ReviewMove,
  before?: Analysis,
  after?: Analysis,
  book = false,
): Rating | undefined {
  if (isForced(m)) return "forced";
  const a = score(before),
    b = score(after);

  if (!a || !b) return book ? "4" : undefined;
  const side = m.before.split(" ")[1] === "w" ? 1 : -1;
  const start = value(a) * side,
    end = value(b) * side;
  const best = before?.bestMoveUci
    ? playedUci(m) === before.bestMoveUci
    : before?.lines[0]?.san.split(" ")[0] === m.san;
  const chanceLoss = winChance(start) - winChance(end);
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
    return best ? "7" : chanceLoss >= 0.22 ? "1" : "2";

  // A winning side spends one of its own moves on this ply.
  // M3 must become M2 (or faster), and M1 must end in signed M0.
  if (
    a.mateIn !== undefined &&
    start > 0 &&
    b.mateIn !== undefined &&
    end > 0
  ) {
    const delay = Math.abs(b.mateIn) + 1 - Math.abs(a.mateIn);
    if (delay > 0) return delay === 1 ? "3" : "2";
  }
  const block = best && interposes(m);
  if (b.mateIn !== undefined && end > 0) {
    return best ? (block ? "8" : "7") : "6";
  }
  if (!best && m.classification === "miss") return "2b";
  if (book) return "4";
  const loss = start - end;
  if (best) {
    const second = before?.lines[1];
    const only =
      loss < inaccuracyCp && second && start - value(second) * side >= 150;
    return only || block || (m.san.includes("x") && conversion(m)) ? "8" : "7";
  }
  if (start >= 180 && end < 60 && loss >= 150) return "2b";
  if (chanceLoss >= 0.22) return "1";
  if (chanceLoss < 0.03) return "6";
  if (loss >= 120) return "2";
  if (loss >= inaccuracyCp) return "3";
  return loss <= 20 ? "6" : "5";
}

export function soundMove(
  m: ReviewMove,
  before: Analysis,
  after: Analysis,
  rating?: Rating,
) {
  if (
    !rating ||
    !["4", "5", "6", "7", "8"].includes(rating) ||
    before.mock ||
    after.mock ||
    after.terminal
  )
    return false;
  const a = score(before),
    b = score(after);
  if (!a || !b) return false;
  const side = m.before.split(" ")[1] === "w" ? 1 : -1;
  if (b.mateIn !== undefined && b.mateIn * side < 0) return false;
  return (
    a.cp === undefined ||
    b.cp === undefined ||
    (a.cp - b.cp) * side < inaccuracyCp
  );
}

export function rankedMove(m: ReviewMove, before: Analysis) {
  const played = playedUci(m);
  const side = m.before.split(" ")[1] === "w" ? 1 : -1;
  const best = before.lines[0];
  if (!best) return false;
  if (before.bestMoveUci === played) return true;
  return before.lines.some((l) => {
    if (l.rank < 1 || l.rank > 5 || (l.rank === 1 && before.bestMoveUci))
      return false;
    if (l.pv?.[0] ? l.pv[0] !== played : l.san.split(" ")[0] !== m.san)
      return false;
    if (l.mateIn === undefined && l.cp === undefined) return false;
    if (l.mateIn !== undefined && l.mateIn * side < 0) return false;
    if (best.mateIn !== undefined && best.mateIn * side > 0)
      return (
        l.mateIn !== undefined && Math.abs(l.mateIn) <= Math.abs(best.mateIn)
      );
    return (value(best) - value(l)) * side < inaccuracyCp;
  });
}

export function classifyMove(
  m: ReviewMove,
  before?: Analysis,
  after?: Analysis,
  book = false,
): { rating: Rating | undefined; stunningReason?: StunningReason } {
  const rating = ordinaryRating(m, before, after, book);
  if (
    !before ||
    !after ||
    !soundMove(m, before, after, rating) ||
    !rankedMove(m, before)
  )
    return { rating };
  const reason = stunningReason(m, before, after);
  return reason ? { rating: "9", stunningReason: reason } : { rating };
}
export function classify(
  m: ReviewMove,
  before?: Analysis,
  after?: Analysis,
  book = false,
) {
  return classifyMove(m, before, after, book).rating;
}

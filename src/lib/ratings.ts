import type { Evaluation, SearchLimit } from "./stockfish";
import type { ReviewMove } from "../types/chess";
import { Chess } from "chess.js";
import { materialGain, points } from "./material";
export type Analysis = {
  mock: boolean;
  depth?: number;
  bestMoveUci?: string;
  terminal?: Evaluation;
  limit?: SearchLimit;
  lines: (Evaluation & { rank: number; san: string })[];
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
    brilliant: "9",
    great: "8",
    good: "5",
    book: "4",
    blunder: "1",
  };
  if (Object.hasOwn(legacy, name)) return legacy[name];
  return (Object.keys(labels) as Rating[]).find(
    (key) => key === name || labels[key].toLowerCase() === name,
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

// Replay the available PV, including promotions and delayed recaptures.
// A reply containing "x" alone doesn't establish a sacrifice.
function exchange(m: ReviewMove, reply: string | undefined, block = false) {
  try {
    const board = new Chess(m.before);
    const played = board.move(m.san, { strict: true });
    if (played.after !== m.after) return;
    let net = materialGain(played);
    const offered = points[played.piece];
    if (played.captured && net - offered >= 2) return "conversion";
    if (!reply || offered < 3 || net >= offered || played.promotion) return;
    const [first, ...rest] = reply.trim().split(/\s+/);
    const response = board.move(first, { strict: true });
    const captured =
      response.to === played.to && response.captured === played.piece;
    // A truncated capture may be followed by an immediate material recovery.
    if (block && (!captured || !rest.length)) return;
    // A threatening reply must attack the offered piece with the replying unit.
    // Require an actual continuation that ignores the threat, not a retreat.
    if (
      !captured &&
      (!rest.length ||
        !board.attackers(played.to, response.color).includes(response.to))
    )
      return;
    net -= materialGain(response);
    let sacrificed = captured && net < 0;
    for (const san of rest) {
      const move = board.move(san, { strict: true });
      if (!captured && move.color === played.color && move.from === played.to)
        return;
      net += (move.color === played.color ? 1 : -1) * materialGain(move);
      if (net >= 0) sacrificed = false;
    }
    return sacrificed ? "sacrifice" : "offer";
  } catch {
    // An incomplete or stale line cannot prove a sacrifice.
    return;
  }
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
// Only an explicit alternative from this pass can qualify as near-best.
export function nearBest(m: ReviewMove, before?: Analysis) {
  const top = score(before);
  const played = before?.lines.find(
    (l) => l.rank > 1 && l.san.split(" ")[0] === m.san,
  );
  if (!top || !played) return false;
  const side = m.before.split(" ")[1] === "w" ? 1 : -1;
  if (top.mateIn !== undefined)
    return top.mateIn * side > 0 && played.mateIn === top.mateIn;
  return (
    top.cp !== undefined &&
    played.cp !== undefined &&
    Math.abs(top.cp - played.cp) <= 20
  );
}

function refutedOffer(
  m: ReviewMove,
  after: Analysis,
  side: number,
  start: number,
  end: number,
  block: boolean,
) {
  // The setup must win against best defence too. A trap alone is insufficient.
  if (end < 150 || winChance(start) - winChance(end) > 0.03) return false;
  return after.lines.some((line) => {
    const result = value(line) * side;
    const mate = line.mateIn !== undefined && result > 0;
    // A real sacrifice accepted in the best defence can preserve a forced
    // mate. A speculative alternative or a mere attack cannot prove one.
    const primary = line.rank === 1;
    if (block && !primary) return false;
    const baseline = Math.max(0, start, primary ? 0 : end);
    const unlocksMate = mate && baseline < 400;
    const swing =
      !mate && result >= 400 && winChance(result) - winChance(baseline) >= 0.2;
    if (!(primary && mate) && !unlocksMate && !swing) return false;
    const trade = exchange(m, line.san, block);
    if (primary && mate && trade === "sacrifice") return true;
    if (block || (!unlocksMate && !swing)) return false;
    return (
      (trade === "sacrifice" || trade === "offer") &&
      line.san.trim().includes(" ")
    );
  });
}
export function classify(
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
  const candidate = best || nearBest(m, before);
  const block = candidate && interposes(m);
  if (after && candidate && refutedOffer(m, after, side, start, end, block))
    return "9";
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
    const trade =
      only || m.san.includes("x")
        ? exchange(m, after?.lines[0]?.san, block)
        : undefined;
    if (
      only &&
      start >= 150 &&
      end >= 150 &&
      loss <= 20 &&
      trade === "sacrifice"
    )
      return "9";
    return only || block || trade === "conversion" ? "8" : "7";
  }
  if (start >= 180 && end < 60 && loss >= 150) return "2b";
  if (chanceLoss >= 0.22) return "1";
  if (chanceLoss < 0.03) return "6";
  if (loss >= 120) return "2";
  if (loss >= inaccuracyCp) return "3";
  return loss <= 20 ? "6" : "5";
}

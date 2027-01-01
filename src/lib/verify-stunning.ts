import { engineEntitlement } from "./engine-tier";
import { formatPvSan } from "./review";
import {
  classifyMove,
  rankedMove,
  soundMove,
  playedUci,
  type Analysis,
} from "./ratings";
import { offerCaptures, type StunningReason } from "./stunning";
import type { Stockfish } from "./stockfish";
import type { ReviewMove } from "../types/chess";

export const verificationDepth = engineEntitlement().cap;
export const verificationBudgetMs = 12000;
export type Verification = { before: Analysis; after: Analysis };

export async function verifyStunning(
  engine: Pick<Stockfish, "analyze">,
  move: ReviewMove,
  current: () => boolean,
  budget = verificationBudgetMs,
  reason?: StunningReason,
  checkRanking = false,
): Promise<Verification | undefined> {
  const deadline = performance.now() + budget;
  async function search(
    fen: string,
    multipv: 1 | 2 | 5 = 1,
    searchMoves?: string[],
  ): Promise<Analysis | undefined> {
    const timeoutMs = deadline - performance.now();
    if (!current() || timeoutMs <= 0) return;
    const result = await engine.analyze(fen, {
      depth: verificationDepth,
      multipv,
      searchMoves,
      timeoutMs,
    });
    const top = result.lines[0];
    if (
      !current() ||
      performance.now() > deadline ||
      result.mock ||
      result.limit ||
      top?.depth !== verificationDepth ||
      top.rank !== 1 ||
      !top.pv.length ||
      (searchMoves && !searchMoves.includes(top.pv[0]))
    )
      return;
    const san = formatPvSan(fen, top.pv, top.pv.length);
    if (!san || san.split(" ").length !== top.pv.length) return;
    return {
      mock: false,
      depth: top.depth,
      bestMoveUci: top.pv[0],
      lines: result.lines
        .filter((l) => l.depth === verificationDepth)
        .map((l) => ({ ...l, san: formatPvSan(fen, l.pv) })),
    };
  }
  // A single line already proves first place. Spend the MultiPV budget
  // only for a lower-ranked candidate or if the top choice changes.
  let before = await search(
    move.before,
    checkRanking ? 5 : reason === 3 ? 2 : 1,
  );
  if (before && !checkRanking && before.bestMoveUci !== playedUci(move))
    before = await search(move.before, 5);
  if (!before) return;
  const after = await search(move.after);
  if (!after) return;
  const verdict = classifyMove(move, before, after);
  if (
    !verdict.stunningReason &&
    soundMove(move, before, after, verdict.rating) &&
    rankedMove(move, before) &&
    after.lines[0].mateIn === undefined
  ) {
    const captures = offerCaptures(move);
    if (captures.length && !captures.includes(after.bestMoveUci!)) {
      const restricted = await search(move.after, 1, captures);
      if (!restricted) return;
      after.offer = restricted.lines[0];
    }
  }
  if (current()) return { before, after };
}

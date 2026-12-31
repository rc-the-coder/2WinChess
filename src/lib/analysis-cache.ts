import type { Evaluation } from "./stockfish";
import { Chess } from "chess.js";
import { get, set } from "idb-keyval";
import { allowedDepth } from "./engine-tier";
import {
  classifyMove,
  playedUci,
  score,
  type Rating,
  type Analysis,
} from "./ratings";
import type { ReviewMove } from "../types/chess";
export type DepthMode = number | "auto";
export function reviewDepth(fen: string, ply: number, mode: DepthMode) {
  if (mode !== "auto") return allowedDepth(mode);
  const pieces = fen.split(" ")[0].match(/[a-z]/gi)?.length ?? 0;
  return pieces <= 10 || ply <= 20 ? 18 : 19;
}
// Keep the halfmove clock for draw adjudication, discard fullmove numbering.
export function positionKey(fen: string, depth: number) {
  return fen.trim().split(/\s+/).slice(0, 5).join(" ") + "|" + depth;
}

export type MoveRecord = Readonly<{
  fen: string;
  variationId: string;
  ratingDepth: number;
  playedMoveUci: string;
  bestMoveUci: string;
  evalBefore: Readonly<Evaluation>;
  evalAfter: Readonly<Evaluation>;
  rating: Rating;
  stunningReason?: import("./stunning").StunningReason;
  countsForAccuracy: boolean;
}>;
function snapshot({ cp, mateIn }: Evaluation) {
  return Object.freeze({ cp, mateIn });
}
export function reached(a: Analysis | undefined, target: number) {
  return a?.depth ?? a?.limit?.reached ?? target;
}
export function matchedKey(fen: string, depth: number) {
  return positionKey(fen, depth) + "|matched";
}
type Entry = {
  analysis: Analysis;
  ratings: Map<string, { child: Analysis; record: MoveRecord }>;
};
export class AnalysisCache {
  private entries = new Map<string, Entry>();
  constructor(private capacity = 1024) {}
  get(key: string) {
    const e = this.entries.get(key);
    if (e) {
      this.entries.delete(key);
      this.entries.set(key, e);
    }
    return e?.analysis;
  }
  put(key: string, analysis: Analysis) {
    this.entries.delete(key);
    this.entries.set(key, { analysis, ratings: new Map() });
    if (this.entries.size > this.capacity)
      this.entries.delete(this.entries.keys().next().value!);
  }

  matched(fen: string, target: number, depth: number) {
    const child = this.get(positionKey(fen, target));
    if (child?.terminal || (score(child) && reached(child, target) === depth))
      return child;
    return this.get(matchedKey(fen, depth));
  }
  record(
    move: ReviewMove,
    variationId: string,
    target: number,
    book: boolean,
  ): MoveRecord | undefined {
    const entry = this.entries.get(positionKey(move.before, target));
    const before = entry?.analysis,
      a = score(before);
    if (!entry || !before || !a || !before.bestMoveUci || !before.lines[0]?.san)
      return;
    const ratingDepth = reached(before, target);
    const child = this.matched(move.after, target, ratingDepth),
      b = score(child);
    if (
      !child ||
      !b ||
      (!child.terminal && reached(child, target) !== ratingDepth)
    )
      return;
    const tag = JSON.stringify([
      variationId,
      ratingDepth,
      playedUci(move),
      book,
      move.classification,
    ]);
    const hit = entry.ratings.get(tag);
    if (hit?.child === child) return hit.record;
    const { rating, stunningReason } = classifyMove(move, before, child, book);
    if (!rating) return;
    const record = Object.freeze({
      fen: positionKey(move.before, ratingDepth).split("|")[0],
      variationId,
      ratingDepth,
      playedMoveUci: playedUci(move),
      bestMoveUci: before.bestMoveUci,
      evalBefore: snapshot(a),
      evalAfter: snapshot(b),
      rating,
      ...(stunningReason ? { stunningReason } : {}),
      countsForAccuracy: rating !== "forced",
    });
    entry.ratings.set(tag, { child, record });
    if (entry.ratings.size > 128)
      entry.ratings.delete(entry.ratings.keys().next().value!);
    return record;
  }
  // Ratings are derived again after reload. Never persist mock evaluations.
  async load(owner: string) {
    const rows = await get<[string, Analysis][]>("sf19-v4:" + owner).catch(
      () => undefined,
    );
    for (const [key, a] of rows ?? []) {
      // Older snapshots stored only the SAN line and requested depth.
      if (!a.terminal && !a.bestMoveUci) {
        try {
          a.bestMoveUci = new Chess(key.split("|")[0] + " 1").move(
            a.lines[0].san.split(" ")[0],
            { strict: true },
          ).lan;
        } catch {
          continue;
        }
      }
      this.put(key, a);
    }
  }
  save(owner: string) {
    const rows = [...this.entries]
      .filter(([, e]) => !e.analysis.mock)
      .map(([k, e]) => [k, e.analysis]);
    void set("sf19-v4:" + owner, rows).catch(() => {});
  }
}

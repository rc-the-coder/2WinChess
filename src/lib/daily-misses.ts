import { AnalysisCache, reviewDepth } from "./analysis-cache";
import { quickDepth } from "./stockfish";
import { labels, retryRating } from "./ratings";
import { formatPvSan } from "./review";
import { get, update } from "idb-keyval";
import type { MissPuzzle, GameRecord } from "../types/chess";
import type { MoveRecord } from "./analysis-cache";

export function reviewMiss(
  game: GameRecord,
  i: number,
  record?: MoveRecord,
): MissPuzzle | undefined {
  const move = game.moves[i];
  if (!record || !retryRating(record.rating) || move.classification === "miss")
    return;
  const solution = formatPvSan(move.before, [record.bestMoveUci]);
  if (!solution || solution === move.san) return;
  return {
    id: game.id + ":" + (i + 1),
    gameId: game.id,
    ply: i + 1,
    title: labels[record.rating] + " - " + game.white + " vs " + game.black,
    fen: move.before,
    solution,
    hint: "Look for a stronger alternative to " + move.san + ".",
  };
}
// Retain only review ordering. Overflow positions are never queued.
export function markReview(owner: string, id: string) {
  void update<string[]>("review-order:" + owner, (ids) =>
    [id, ...(ids ?? []).filter((x) => x !== id)].slice(0, 100),
  ).catch(() => {});
}
export async function recentMisses(owner: string, games: GameRecord[]) {
  const order = await get<string[]>("review-order:" + owner).catch(
    () => undefined,
  );
  if (!order?.length) return [];
  const cache = new AnalysisCache();
  await cache.load(owner);
  const latest: MissPuzzle[] = [];
  for (const id of order) {
    const game = games.find((g) => g.id === id);
    if (!game) continue;
    for (let i = game.moves.length - 1; i >= 0; i--) {
      const m = game.moves[i];
      const depths = new Set([
        20,
        reviewDepth(m.before, i, "auto"),
        19,
        18,
        quickDepth,
      ]);
      for (const depth of depths) {
        const record = cache.record(m, "main", depth, false);
        if (!record) continue;
        const miss = reviewMiss(game, i, record);
        if (miss) latest.push(miss);
        break;
      }
      if (latest.length === 5) return latest.reverse();
    }
  }
  return latest.reverse();
}

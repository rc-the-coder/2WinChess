import eco from "./eco.json";
import type { ReviewMove } from "../types/chess";
const positions: Record<string, string[]> = eco;
export function openingAt(fen: string) {
  const row = positions[fen.split(" ").slice(0, 4).join(" ")];
  return row ? { eco: row[0], opening: row[1] } : undefined;
}
export function detectOpening(moves: ReviewMove[], header?: string) {
  for (let i = moves.length - 1; i >= 0; i--) {
    const match = openingAt(moves[i].after);
    if (match) return match;
  }
  return {
    opening: header?.trim() && header !== "?" ? header : "Unknown opening",
  };
}

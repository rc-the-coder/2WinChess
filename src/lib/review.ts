import { Chess } from "chess.js";

export function formatPvSan(fen: string, pv: readonly string[], maxPlies = 5) {
  const game = new Chess(fen);
  const san: string[] = [];
  for (const move of pv) {
    if (san.length >= maxPlies || typeof move !== "string") break;
    const match = /^([a-h][1-8])([a-h][1-8])([qrbn])?$/.exec(move);
    if (!match) break;
    const [, from, to, promotion] = match;
    try {
      san.push(game.move({ from, to, promotion }).san);
    } catch {
      break;
    }
  }
  return san.join(" ");
}

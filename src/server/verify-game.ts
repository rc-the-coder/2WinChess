import { Chess, type Move, type Square } from "chess.js";
import type { Player } from "../types/chess";
import type { External } from "../lib/chesscom-link";

// Chess.com live callbacks encode each ply as a TCN pair, starting at a1.
function squareIndex(square: Square) {
  return square.charCodeAt(0) - 97 + 8 * (Number(square[1]) - 1);
}
function tcn(move: Move) {
  const squares =
    "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789!?";
  const from = squareIndex(move.from),
    to = squareIndex(move.to);
  if (!move.promotion) return squares[from] + squares[to];
  const index = 3 * "qnrb".indexOf(move.promotion) + (to % 8) - (from % 8) + 1;
  return squares[from] + "{~}(^)[_]@#$"[index];
}
function matchesPlayer(
  name: string | undefined,
  elo: string | undefined,
  p?: Player,
) {
  return (
    !!p?.rating &&
    (!name || name === "?" || name.toLowerCase() === p.name.toLowerCase()) &&
    (!elo || Number(elo) === p.rating)
  );
}
function replay(pgn: string) {
  const board = new Chess();
  board.loadPgn(pgn);
  return board;
}
type Evidence = {
  moves?: string;
  callback?: External["callback"];
  fen?: string;
  externalId: string;
  provider: "chesscom" | "lichess";
};
export function verifyGame(
  pgn: string,
  white: Player | undefined,
  black: Player | undefined,
  e: Evidence,
) {
  try {
    if (!pgn || pgn.length > 200000) return false;
    const board = replay(pgn),
      h = board.getHeaders();
    if (
      !matchesPlayer(h.White, h.WhiteElo, white) ||
      !matchesPlayer(h.Black, h.BlackElo, black)
    )
      return false;
    const moves = board.history();
    if (!moves.length) return false;
    if (e.provider === "lichess") {
      if (!e.moves) return false;
      const san = e.moves.trim().split(/\s+/);
      return moves.length === san.length && moves.every((m, i) => m === san[i]);
    }
    // For archive sync the server receives the canonical PGN directly.
    // Cross-check its final position and, for links, the separate callback line.
    if (e.fen && board.fen().split(" ")[0] !== e.fen.split(" ")[0])
      return false;
    const c = e.callback;
    if (!c) return !!e.fen;
    if (c.id != null && String(c.id) !== e.externalId.split("-")[1])
      return false;
    if (c.plyCount != null && Number(c.plyCount) !== moves.length) return false;
    if (
      c.moveList &&
      board.history({ verbose: true }).map(tcn).join("") !== c.moveList
    )
      return false;
    if (c.pgn && replay(c.pgn).history().join(" ") !== moves.join(" "))
      return false;
    return !!(c.moveList || c.pgn);
  } catch {
    return false;
  }
}

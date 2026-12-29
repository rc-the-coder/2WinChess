import { Chess, type Move } from "chess.js";
import type { Arrow } from "react-chessboard";
export const arrowModes = {
  best: {
    label: "Best move",
    color: "#21965a",
    hint: "First move in the top Stockfish line",
  },
  attack: {
    label: "Attack",
    color: "#e49a21",
    hint: "Legal captures for the side to move",
  },
  fork: {
    label: "Fork",
    color: "#7260df",
    hint: "Moves that attack at least two enemy pieces other than pawns",
  },
  mate: {
    label: "Checkmate threat",
    color: "#dc3648",
    hint: "Mate in one for the mover, or for the opponent if allowed a free turn",
  },
};
export type Modes = Record<keyof typeof arrowModes, boolean>;
export const defaults: Modes = {
  best: true,
  attack: false,
  fork: false,
  mate: false,
};
function fork(m: Move) {
  const next = new Chess(m.after);
  let count = 0;
  for (const piece of next.board().flat()) {
    if (!piece || piece.color === m.color || piece.type === "p") continue;
    if (next.attackers(piece.square, m.color).includes(m.to) && ++count === 2)
      return true;
  }
  return false;
}
export function reviewArrows(fen: string, modes: Modes, best?: string) {
  if (!modes.attack && !modes.fork && !modes.mate && (!best || !modes.best))
    return [];
  const game = new Chess(fen),
    arrows = new Map<string, Arrow>();
  function add(m: Move, type: keyof Modes) {
    arrows.set(m.from + m.to, {
      startSquare: m.from,
      endSquare: m.to,
      color: arrowModes[type].color,
    });
  }
  const moves = game.moves({ verbose: true });
  for (const m of moves) {
    if (modes.attack && m.captured) add(m, "attack");
    if (modes.fork && fork(m)) add(m, "fork");
    if (modes.mate && m.san.endsWith("#")) add(m, "mate");
  }
  if (modes.mate && moves.length && !game.inCheck()) {
    game.move(null);
    for (const move of game.moves({ verbose: true }))
      if (move.san.endsWith("#")) add(move, "mate");
  }
  const candidate = moves.find((m) => m.san === best);
  if (modes.best && candidate) add(candidate, "best");
  return [...arrows.values()];
}

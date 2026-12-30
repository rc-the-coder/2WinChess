import { Chess, type Move } from "chess.js";
import type { Arrow } from "react-chessboard";
import { findForks } from "./forks";
import type { Analysis } from "./ratings";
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
    hint: "Forks with at least two viable threats, including checks and winning captures",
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
export function reviewArrows(
  fen: string,
  modes: Modes,
  best?: string,
  analysis?: Analysis,
) {
  if (!modes.attack && !modes.fork && !modes.mate && (!best || !modes.best))
    return [];
  const game = new Chess(fen),
    arrows = new Map<string, Arrow>();
  const primary = new Set<string>();
  function add(m: Move, type: keyof Modes) {
    if (type === "best" || type === "mate") primary.add(m.to);
    arrows.set(m.from + m.to, {
      startSquare: m.from,
      endSquare: m.to,
      color: arrowModes[type].color,
    });
  }
  const moves = game.moves({ verbose: true });
  for (const m of moves) {
    if (modes.attack && m.captured) add(m, "attack");
    if (modes.mate && m.san.endsWith("#")) add(m, "mate");
  }
  if (modes.mate && moves.length && !game.inCheck()) {
    game.move(null);
    for (const move of game.moves({ verbose: true }))
      if (move.san.endsWith("#")) add(move, "mate");
  }
  const candidate = moves.find((m) => m.san === best || m.lan === best);
  if (modes.best && candidate) add(candidate, "best");
  if (modes.fork) {
    const connect = (startSquare: string, endSquare: string) => {
      if (primary.has(endSquare)) return;
      arrows.set(startSquare + endSquare, {
        startSquare,
        endSquare,
        color: arrowModes.fork.color,
      });
    };
    for (const { setup, from, targets } of findForks(
      moves,
      candidate,
      analysis,
    )) {
      if (setup && primary.has(from) && !arrows.has(setup.from + from))
        continue;
      if (setup) connect(setup.from, from);
      for (const target of targets) connect(from, target);
    }
  }
  return [...arrows.values()];
}

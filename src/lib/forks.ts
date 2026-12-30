import { Chess, type Move, type Square } from "chess.js";
import { materialGain } from "./material";
import { inaccuracyCp, type Analysis } from "./ratings";

// Either side may decline the next exchange. Rebuilding legal captures after
// each take accounts for pins, king safety, promotions and newly opened lines.
function exchange(move: Move, budget: { left: number }): number {
  if (move.san.endsWith("#")) return Infinity;
  if (--budget.left < 0) return NaN;
  const board = new Chess(move.after);
  let reply = 0;
  for (const square of board.attackers(move.to)) {
    for (const take of board.moves({ square, verbose: true })) {
      if (take.to !== move.to || !take.captured) continue;
      reply = Math.max(reply, exchange(take, budget));
      if (Number.isNaN(reply)) return NaN;
    }
  }
  return materialGain(move) - reply;
}

export function exchangeDelta(move: Move) {
  // Fail closed in unusually dense positions instead of blocking the board.
  return exchange(move, { left: 64 });
}

type Fork = { from: Square; targets: Square[]; setup?: Move };

// Only consult MultiPV at its root. Projected targets have a different FEN.
function goodCapture(move: Move, analysis?: Analysis) {
  if (move.san.endsWith("#")) return true;
  if (analysis && !analysis.mock) {
    const line = analysis.lines.find((l) => l.san.split(" ")[0] === move.san);
    const side = move.color === "w" ? 1 : -1;
    if (line?.mateIn !== undefined) return line.mateIn * side > 0;
    const top = analysis.lines[0];
    if (
      line?.cp !== undefined &&
      top?.cp !== undefined &&
      (top.cp - line.cp) * side >= inaccuracyCp
    )
      return false;
    if (
      line?.cp !== undefined &&
      top?.mateIn !== undefined &&
      top.mateIn * side > 0
    )
      return false;
  }
  return exchangeDelta(move) > 0;
}
function viable(captures: Move[], analysis?: Analysis) {
  const targets = new Set<Square>();
  for (const m of captures) {
    if (m.captured && m.captured !== "p" && goodCapture(m, analysis))
      targets.add(m.to);
  }
  return [...targets];
}

// For a checking move the opponent must respond. Count the king once as
// a forcing target and test the remaining threats against legal evasions.
function threats(move: Move): Square[] {
  const next = new Chess(move.after);
  const attacked = next
    .board()
    .flat()
    .filter(
      (p) =>
        p &&
        p.color !== move.color &&
        p.type !== "p" &&
        next.attackers(p.square, move.color).includes(move.to),
    );
  if (
    attacked.length < 2 ||
    move.san.endsWith("#") ||
    !(exchangeDelta(move) >= 0)
  )
    return [];
  if (!next.inCheck()) {
    // Evaluate the threatened captures without assuming an actual reply.
    next.move(null);
    return viable(next.moves({ square: move.to, verbose: true }));
  }
  const king = attacked.find((p) => p?.type === "k");
  let remaining = attacked.flatMap((p) =>
    p && p.type !== "k" ? [p.square] : [],
  );
  for (const reply of next.moves({ verbose: true })) {
    if (reply.to === move.to) return [];
    const board = new Chess(reply.after);
    const safe = viable(
      board
        .moves({ square: move.to, verbose: true })
        .filter((m) => remaining.includes(m.to)),
    );
    remaining = remaining.filter((square) => safe.includes(square));
    if (remaining.length + (king ? 1 : 0) < 2) return [];
  }
  return king ? [king.square, ...remaining] : remaining;
}

export function findForks(
  moves: Move[],
  best?: Move,
  analysis?: Analysis,
): Fork[] {
  const groups = new Map<Square, Move[]>();
  for (const m of moves) {
    if (!m.captured || m.captured === "p") continue;
    const group = groups.get(m.from) ?? [];
    group.push(m);
    groups.set(m.from, group);
  }
  const forks: Fork[] = [];
  for (const [from, group] of groups) {
    if (group.length < 2) continue;
    const targets = viable(group, analysis);
    if (targets.length >= 2) forks.push({ from, targets });
  }
  if (forks.length) return forks;
  // Keep the existing fork-in-one hint, but never superimpose multiple
  // hypothetical positions. Prefer the engine line, then forcing checks.
  const candidates = [
    ...new Set([best, ...moves.filter((m) => m.san.endsWith("+")), ...moves]),
  ];
  for (const setup of candidates) {
    if (!setup) continue;
    const targets = threats(setup);
    if (targets.length >= 2) return [{ setup, from: setup.to, targets }];
  }
  return [];
}

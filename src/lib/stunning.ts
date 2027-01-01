import { Chess, type Move, type Color, type Square } from "chess.js";
import type { ReviewMove } from "../types/chess";
import type { Analysis } from "./ratings";
import { materialGain, exchangeDelta } from "./material";

export type StunningReason = 1 | 2 | 3 | 4;
type Line = Analysis["lines"][number];

function outcome(line: Line, side: number) {
  return Math.sign((line.mateIn ?? line.cp ?? 0) * side);
}

function play(board: Chess, token: string, uci: boolean) {
  if (!uci) return board.move(token, { strict: true });
  if (!/^[a-h][1-8][a-h][1-8][qrbn]?$/.test(token))
    throw new Error("Invalid PV");
  return board.move({
    from: token.slice(0, 2),
    to: token.slice(2, 4),
    promotion: token[4],
  });
}

// Provable wrong-bishop fortress: the bare king occupies the rook pawn's
// promotion corner, which neither the pawn nor the bishop can attack.
function fortress(board: Chess, defender: Color) {
  const pieces = board
    .board()
    .flat()
    .filter((p) => p && p.type !== "k");
  if (pieces.length !== 2) return false;
  const pawn = pieces.find((p) => p?.type === "p"),
    bishop = pieces.find((p) => p?.type === "b");
  if (
    !pawn ||
    !bishop ||
    pawn.color === defender ||
    bishop.color === defender ||
    !"ah".includes(pawn.square[0])
  )
    return false;
  const corner = (pawn.square[0] + (pawn.color === "w" ? "8" : "1")) as Square;
  const king = board.get(corner);
  return (
    king?.color === defender &&
    king.type === "k" &&
    board.squareColor(corner) !== board.squareColor(bishop.square)
  );
}

// Only probe direct piece offers when the main defence declines. Searching
// unrelated hanging pieces would turn ordinary moves into speculative sacs.
export function offerCaptures(m: ReviewMove) {
  const played = new Chess(m.before).move(m.san);
  if (played.piece === "p" || played.piece === "k") return [];
  const board = new Chess(m.after);
  if (!board.isAttacked(played.to, board.turn())) return [];
  return board
    .moves({ verbose: true })
    .filter(
      (t) =>
        t.to === played.to &&
        t.captured &&
        exchangeDelta(t) > materialGain(played),
    )
    .map((t) => t.lan);
}

function acceptance(
  played: Move,
  line: Line,
  losing: boolean,
  existingMate: boolean,
  side: number,
): StunningReason | undefined {
  const board = new Chess(played.after);
  const tokens = line.pv ?? line.san.trim().split(/\s+/);
  if (!tokens.length) return;
  const take = play(board, tokens[0], !!line.pv);
  // A check or attack alone proves nothing.
  if (!take.captured || materialGain(take) <= materialGain(played)) return;
  // The capture has to cost material even after legal same-square recaptures.
  if (!(exchangeDelta(take) > materialGain(played))) return;
  let net = materialGain(played) - materialGain(take);
  let promoted = false,
    forcing = true;
  for (const token of tokens.slice(1)) {
    if (board.isGameOver()) return;
    const ours = board.turn() === played.color;
    const only = board.moves().length === 1;

    const move = play(board, token, !!line.pv);
    const priorNet = net;
    net += (ours ? 1 : -1) * materialGain(move);
    if (ours && move.promotion) promoted = true;
    if (
      !only &&
      !move.captured &&
      !move.promotion &&
      !board.inCheck() &&
      priorNet <= 0
    )
      forcing = false;
  }
  // A root mate score includes the sacrifice itself. Require the offered
  // piece to fall and the actual mating sequence to be present in the PV.
  if (
    existingMate &&
    (take.to !== played.to || !board.isCheckmate() || line.mateIn === undefined)
  )
    return;
  if (board.isDraw() || fortress(board, played.color)) {
    return losing && line.cp === 0 ? 3 : undefined;
  }
  if (line.mateIn !== undefined) {
    if (board.isCheckmate() && board.turn() === played.color) return;
    return outcome(line, side) > 0 ? 2 : undefined;
  }
  if (board.isCheckmate()) return;
  if (!forcing || net <= 0) return;
  // Avoid counting a temporary gain when the line cuts off before a recapture.
  if (board.turn() !== played.color) {
    for (const reply of board.moves({ verbose: true })) {
      if (reply.captured && !(exchangeDelta(reply) < net)) return;
    }
  }
  // A promotion must leave at least a minor piece of net profit.
  if (promoted) return net >= 3 ? 4 : undefined;
  return 1;
}

function clearlyLosing(line: Line, side: number) {
  return line.mateIn !== undefined
    ? line.mateIn * side < 0
    : (line.cp ?? 0) * side <= -200;
}

export function stunningReason(
  m: ReviewMove,
  before: Analysis,
  after: Analysis,
): StunningReason | undefined {
  const prior = before.lines.find((l) => l.rank === 1),
    top = after.lines.find((l) => l.rank === 1);
  if (before.mock || after.mock || !prior || !top) return;
  const root = new Chess(m.before);
  const played = root.move(m.san, { strict: true });
  if (played.after !== m.after || root.isGameOver()) return;
  const side = played.color === "w" ? 1 : -1;
  const existingMate = prior.mateIn !== undefined && prior.mateIn * side > 0;
  const losing =
    clearlyLosing(prior, side) ||
    (prior.cp === 0 &&
      before.lines.some((l) => l.rank === 2 && clearlyLosing(l, side)));
  try {
    // A restricted capture search must never replace the unrestricted PV.
    const reply = after.bestMoveUci;
    if (
      reply &&
      (top.pv?.[0] ??
        new Chess(m.after).move(top.san.split(" ")[0], { strict: true })
          .lan) !== reply
    )
      return;
    const direct = acceptance(played, top, losing, existingMate, side);
    if (direct) return direct;
    const take = after.offer;
    if (!take?.pv?.length || !offerCaptures(m).includes(take.pv[0])) return;
    // Declining must actually improve the defender's outcome. In particular,
    // a draw in a weaker line cannot prove a stalemate save.
    if (
      take.mateIn === undefined &&
      (top.cp === undefined ||
        take.cp === undefined ||
        (take.cp - top.cp) * side <= 0)
    )
      return;
    if (top.mateIn !== undefined) return;
    const reason = acceptance(played, take, losing, existingMate, side);
    return reason === 3 ? undefined : reason;
  } catch {
    // A stale or illegal continuation cannot prove a sacrifice.
    return;
  }
}

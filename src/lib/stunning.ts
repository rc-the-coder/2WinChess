import { Chess, type Move, type Color, type Square } from "chess.js";
import type { ReviewMove } from "../types/chess";
import type { Analysis } from "./ratings";
import { materialGain, exchangeDelta } from "./material";

export type StunningReason = 1 | 2 | 3 | 4 | 5;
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

// A capture must actually put the mover down material. A newly exposed
// piece also counts, but an unrelated piece already hanging does not.
function accepts(played: Move, take: Move) {
  if (!take.captured || materialGain(take) <= materialGain(played))
    return false;
  if (take.to === played.to || take.isEnPassant()) return true;
  const root = new Chess(played.before);
  if (!root.isAttacked(take.to, take.color)) return true;
  if (root.inCheck()) return false;
  root.move(null);
  return !root
    .moves({ verbose: true })
    .some((r) => r.to === take.to && r.captured);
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

function acceptance(
  played: Move,
  line: Line,
  losing: boolean,
  side: number,
): StunningReason | undefined {
  const board = new Chess(played.after);
  const tokens = line.pv ?? line.san.trim().split(/\s+/);
  if (!tokens.length) return;
  const take = play(board, tokens[0], !!line.pv);
  if (!accepts(played, take)) return;
  let net = materialGain(played) - materialGain(take);
  let promoted = false,
    forcing = true,
    forcedDefence = true;
  for (const token of tokens.slice(1)) {
    if (board.isGameOver()) return;
    const ours = board.turn() === played.color;
    const only = board.moves().length === 1;
    if (!ours && !only) forcedDefence = false;
    const move = play(board, token, !!line.pv);
    net += (ours ? 1 : -1) * materialGain(move);
    if (ours && move.promotion) promoted = true;
    if (
      !only &&
      !move.captured &&
      !move.promotion &&
      !board.inCheck() &&
      net <= 0
    )
      forcing = false;
  }
  if (board.isCheckmate())
    return board.turn() !== played.color &&
      (forcedDefence || (outcome(line, side) > 0 && line.mateIn !== undefined))
      ? 2
      : undefined;
  if (board.isDraw() || fortress(board, played.color)) {
    return losing && (forcedDefence || line.cp === 0) ? 3 : undefined;
  }
  if (line.mateIn !== undefined) return outcome(line, side) > 0 ? 2 : undefined;
  if (!forcing || net <= 0) return;
  // Avoid counting a temporary gain when the line cuts off before a recapture.
  if (board.turn() !== played.color) {
    for (const reply of board.moves({ verbose: true })) {
      if (reply.captured && !(exchangeDelta(reply) < net)) return;
    }
  }
  return promoted ? 4 : 1;
}

// A sacrifice may be declined in every displayed PV. Ask the same engine
// for the missing legal captures separately, without changing the eval.
export function missingAcceptances(m: ReviewMove, after: Analysis) {
  const played = new Chess(m.before).move(m.san);
  const seen = new Set(
    [...after.lines, ...(after.acceptances ?? [])]
      .filter((l) => l.pv?.length)
      .map((line) => line.pv?.[0] ?? line.san.split(" ")[0]),
  );
  return new Chess(m.after)
    .moves({ verbose: true })
    .filter((r) => accepts(played, r) && !seen.has(r.lan) && !seen.has(r.san))
    .map((r) => r.lan);
}

// The opponent is on move. A positive mate score against best defence
// covers every reply, including declining a hanging piece. For quiet
// setups, verify an actual mate threat if the opponent passes.
function forcingMate(
  board: Chess,
  top: Line,
  offered: boolean,
  onlyReply: boolean,
) {
  const proof = new Chess(board.fen());
  const tokens = top.pv ?? top.san.trim().split(/\s+/);
  if (!tokens.length) return false;
  try {
    for (const token of tokens) play(proof, token, !!top.pv);
    if (
      proof.isDraw() ||
      (proof.isCheckmate() && proof.turn() !== board.turn())
    )
      return false;
    if (board.inCheck() || offered || onlyReply) return true;
    const pass = new Chess(board.fen());
    pass.move(null);
    return pass.moves().some((s) => s.endsWith("#"));
  } catch {
    return false;
  }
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
  const losing =
    outcome(prior, side) < 0 ||
    (prior.cp === 0 &&
      before.lines.some((l) => l.rank === 2 && outcome(l, side) < 0));
  const replies = root.moves({ verbose: true });
  const offers = replies.filter((r) => accepts(played, r));
  const mate = top.mateIn !== undefined && outcome(top, side) > 0;
  if (top.mateIn !== undefined && !mate) return;
  if (
    mate &&
    offers.length < replies.length &&
    forcingMate(root, top, offers.length > 0, replies.length === 1)
  )
    return 5;
  if (!offers.length) return;
  for (const line of [...after.lines, ...(after.acceptances ?? [])]) {
    try {
      const result = acceptance(played, line, losing, side);
      if (result) return result;
    } catch {
      /* An illegal or stale line cannot supply evidence. */
    }
  }
}

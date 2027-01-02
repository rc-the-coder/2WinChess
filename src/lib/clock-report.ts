import { Chess } from "chess.js";
import type { GameRecord } from "../types/chess";
import type { MoveRecord } from "./analysis-cache";
import { whitePercent } from "./stockfish";

export type Timing = {
  seconds: (number | null)[];
  threshold: number;
  date?: string;
};
export function readTiming(
  game: GameRecord,
  pgn = game.pgn,
  source = game.source,
): Timing | "daily" | undefined {
  if (!source?.verified) return;
  if (source.externalId.startsWith("daily-") || source.correspondence)
    return "daily";
  return parseClocks(game, pgn, source.clocks);
}

// A pasted PGN can display its own annotations without verifying a report.
export function parseClocks(
  game: GameRecord,
  pgn: string,
  providerClocks?: number[],
): Timing | "daily" | undefined {
  const board = new Chess();
  try {
    board.loadPgn(pgn);
  } catch {
    return;
  }
  const h = board.getHeaders();
  if (
    h.TimeControl?.includes("/") ||
    /correspondence|daily chess/i.test(h.Event ?? "")
  )
    return "daily";
  const base = Number(h.TimeControl?.split("+")[0]);
  const threshold = base > 0 ? Math.min(60, base * 0.2) : 30;
  const date = (h.UTCDate ?? h.Date)?.replaceAll(".", "-");
  const moves = board.history({ verbose: true });
  if (
    moves.length !== game.moves.length ||
    moves.some(
      (m, i) =>
        m.san !== game.moves[i].san || m.before !== game.moves[i].before,
    )
  )
    return;
  // Map annotated positions, never shift later clocks over a missing comment.
  const comments = new Map(board.getComments().map((c) => [c.fen, c.comment]));
  const seconds = moves.map((m, i) => {
    const match = comments
      .get(m.after)
      ?.match(/\[%clk\s+(\d+):([0-5]\d):([0-5]\d(?:\.\d+)?)\]/);
    if (match) return +match[1] * 3600 + +match[2] * 60 + +match[3];
    return providerClocks?.length === moves.length ? providerClocks[i] : null;
  });
  if (seconds.some((v) => v !== null))
    return {
      threshold,
      seconds,
      date: date && /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : undefined,
    };
}

export function moveAccuracy(record: MoveRecord, black: boolean) {
  const loss = Math.max(
    0,
    (whitePercent(record.evalBefore) - whitePercent(record.evalAfter)) *
      (black ? -1 : 1),
  );
  return 100 * Math.exp(-loss / 20);
}
export function pressure(
  game: GameRecord,
  records: (MoveRecord | undefined)[],
  timing: Timing,
  black: boolean,
) {
  const moves = game.moves.flatMap((m, i) => {
    const r = records[i],
      left = timing.seconds[i];
    if (
      left == null ||
      !r?.countsForAccuracy ||
      r.rating === "forced" ||
      m.before.includes(" b ") !== black
    )
      return [];
    const accuracy = moveAccuracy(r, black);
    const weight = 1 + 2 * Math.max(0, 1 - left / timing.threshold);
    return [
      {
        ply: i + 1,
        left,
        accuracy,
        weight,
        label: m.before.split(" ")[5] + (black ? "... " : ". ") + m.san,
      },
    ];
  });
  const total = moves.reduce((s, m) => s + m.weight, 0);
  const score = total
    ? moves.reduce((s, m) => s + m.accuracy * m.weight, 0) / total
    : undefined;
  const low = moves
    .filter((m) => m.left <= timing.threshold)
    .sort((a, b) => b.accuracy - a.accuracy || a.left - b.left);
  const lowest = moves.reduce<(typeof moves)[number] | undefined>(
    (a, b) => (!a || b.left < a.left ? b : a),
    undefined,
  );
  return {
    score,
    count: moves.length,
    low: low.length,
    best: low[0],
    worst: low.find((m) => m.accuracy === low.at(-1)?.accuracy),
    lowest,
  };
}
export function clockText(seconds: number) {
  const whole = Math.floor(seconds);
  return (
    Math.floor(whole / 60) +
    ":" +
    String(whole % 60).padStart(2, "0") +
    (seconds < 10 && seconds !== whole
      ? "." + (Math.floor(seconds * 10) % 10)
      : "")
  );
}

export function clocksAtPly(
  game: GameRecord,
  timing: Timing | undefined,
  ply: number,
) {
  const clocks: { white?: number; black?: number } = {};
  if (timing)
    for (let i = Math.min(ply, game.moves.length) - 1; i >= 0; i--) {
      const seconds = timing.seconds[i];
      if (seconds == null) continue;
      const side = game.moves[i].before.includes(" w ") ? "white" : "black";
      clocks[side] ??= seconds;
      if (clocks.white !== undefined && clocks.black !== undefined) break;
    }
  return clocks;
}

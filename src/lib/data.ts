import { Chess } from "chess.js";
import type { GameRecord, MissPuzzle, OpeningLesson } from "../types/chess";
import { detectOpening } from "./openings";
export function parseGame(
  pgn: string,
  id: string,
  source?: GameRecord["source"],
): GameRecord {
  const chess = new Chess();
  chess.loadPgn(pgn);
  const h = chess.getHeaders();
  const moves = chess
    .history({ verbose: true })
    .map(({ san, before, after, from, to }) => ({
      san,
      before,
      after,
      from,
      to,
    }));
  if (!moves.length) throw Error("Empty game");
  return {
    id,
    pgn,
    moves,
    source,
    white: source
      ? (source.white?.name ??
        (!source.verified && h.White && h.White !== "?" ? h.White : "White"))
      : h.White || "White",
    black: source
      ? (source.black?.name ??
        (!source.verified && h.Black && h.Black !== "?" ? h.Black : "Black"))
      : h.Black || "Black",
    whiteRating: source
      ? source.white?.rating
      : Number(h.WhiteElo) || undefined,
    blackRating: source
      ? source.black?.rating
      : Number(h.BlackElo) || undefined,
    result: h.Result || "*",
    ...detectOpening(moves, h.Opening),
  };
}
const short = parseGame(
  `[White "Alex Morgan"]
[Black "Sam Rivera"]
[Opening "Wayward Queen Attack"]
[Result "1-0"]

1. e4 e5 2. Qh5 Nc6 3. Bc4 Nf6 4. d3 d6 5. Qxf7# 1-0`,
  "queen",
);
short.moves[6].classification = "miss";
short.moves[8].classification = "best";
short.moves[0].classification = "book";
const end = new Chess("7k/8/8/8/8/8/P6p/2K5 w - - 0 1");
end.header(
  "White",
  "Sam Rivera",
  "Black",
  "Alex Morgan",
  "Opening",
  "Queen endgame",
  "Result",
  "1/2-1/2",
);
for (const m of [
  "a4",
  "h1=Q",
  "Kb2",
  "Kg8",
  "a5",
  "Kf7",
  "a6",
  "Ke6",
  "a7",
  "Kd5",
  "a8=Q+",
  "Kc5",
  "Qa5+",
  "Kc6",
])
  end.move(m);
for (const m of "Kc2 Qh8 Qb5+ Kc7 Qd5 Qb8 Qh1 Qb4 Qe1 Qb3+ Kc1 Qd1+ Kb2 Qd4+ Ka3 Qd1 Qg3+ Kc8 Kb4 Qd4+ Ka3 Qd1 Kb4 Qc2 Qe1 Qb3+ Kc5 Qa4 Qb4 Qa6 Qa5 Kd7 Qe1 Kc7 Qa5+ Qb6+ Kd5 Kc8 Qd2 Qb3+ Kc5 Qa4 Qe1 Qb3 Qe2 Qa3+ Kd5 Qf8 Qf3 Qb4 Kc6 Qf8 Qg3 Kd8 Qg4 Qh6+ Kb7 Qe6 Qf5 Qd5+ Kb8 Qb3+ Qb5 Qc3 Qa6 Qc7+ Ka8 Qc6+ Qb7 Qf6 Qb3 Qg5 Qd3+ Kc8 Qe4 Qg2 Qd5 Qg4".split(
  " ",
))
  end.move(m);
export const samples = [short, parseGame(end.pgn(), "ending")];
export const misses: MissPuzzle[] = [
  {
    id: "miss1",
    gameId: "queen",
    ply: 7,
    title: "Find the missed win",
    fen: short.moves[6].before,
    solution: "Qxf7#",
    hint: "The bishop on c4 protects f7.",
  },
];

export const lessons: OpeningLesson[] = [
  {
    title: "Italian Game",
    plan: "With pawns on c3 and e4, prepare d4. If Black exchanges on d4, recapture with the c-pawn to build a broad center. Castle before opening files.",
    mistake:
      "An early attack on f7 can leave e4 loose. Count the defenders before sacrificing your bishop.",
    line: ["e4", "e5", "Nf3", "Nc6", "Bc4", "Bc5", "c3"],
    tips: [
      "Control the center and open the bishop’s diagonal.",
      "Black matches your central presence.",
      "Develop with an attack on e5.",
      "Black protects the pawn.",
      "Aim at the vulnerable f7 square.",
      "Black targets f2 in return.",
      "Prepare d4 with pawn support.",
    ],
  },
  {
    title: "Queen’s Gambit",
    plan: "Pressure d5 with c4 and Nc3. If Black takes on c4, prepare e3 and recover the pawn with your bishop. After an exchange on d5, consider b4–b5 to weaken Black’s queenside.",
    mistake:
      "Resist chasing the pawn with an early queen sortie. Black can develop with tempo while your king stays in the center.",
    line: ["d4", "d5", "c4", "e6", "Nc3"],
    tips: [
      "Occupy the center.",
      "Black blocks further advance.",
      "Challenge the d5 pawn.",
      "Black reinforces d5.",
      "Increase the pressure on d5.",
    ],
  },
  {
    title: "Ruy Lopez",
    line: ["e4", "e5", "Nf3", "Nc6", "Bb5", "a6", "Ba4", "Nf6", "O-O"],
    tips: [
      "Claim d5 and clear the bishop’s path toward b5.",
      "Black takes an equal share of the center.",
      "Attack e5 so Black must decide how to defend it.",
      "The knight guards e5, giving your bishop a target.",
      "Pinning is not the point yet. Pressure the piece that protects e5.",
      "The pawn asks your bishop to decide immediately.",
      "Keep the bishop pair and stay on the a4–e8 diagonal.",
      "Black attacks your e4 pawn.",
      "Castle. If Black takes e4, d4 opens lines against the uncastled king.",
    ],
    plan: "After Re1 protects e4, use c3 to prepare d4. In a closed center you can reroute the b1 knight through d2 and f1 to g3, where it supports an attack on f5.",
    mistake:
      "Taking on c6 and grabbing e5 immediately can backfire. After Black recaptures with the d-pawn, the queen can reach d4 and fork your knight and e4 pawn.",
  },
  {
    title: "Open Sicilian",
    line: ["e4", "c5", "Nf3", "d6", "d4", "cxd4", "Nxd4", "Nf6", "Nc3"],
    tips: [
      "Take space and prepare rapid development.",
      "Black controls d4 from the flank.",
      "Develop the knight to support a pawn break on d4.",
      "Black keeps a flexible center and frees the c8 bishop.",
      "Open the center while your pieces can come out quickly.",
      "Black trades a flank pawn for a central pawn.",
      "Recapture with the knight. It influences b5 and f5 from d4.",
      "The knight puts pressure on e4.",
      "Defend e4 with development and keep the queen free to choose a square.",
    ],
    plan: "The exchange leaves White a half-open d-file and Black a half-open c-file. Develop the c1 bishop and decide where your king belongs before expanding on either wing.",
    mistake:
      "A pawn storm before development may leave your center exposed. Watch for a well-timed ...d5 break and pressure on c2.",
  },
];

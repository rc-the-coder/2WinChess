import { Chess } from "chess.js";
import type {
  GameRecord,
  MissPuzzle,
  OpeningLesson,
  PuzzleItem,
} from "../types/chess";
export function parseGame(pgn: string, id: string): GameRecord {
  const chess = new Chess();
  chess.loadPgn(pgn);
  const h = chess.getHeaders();
  const moves = chess
    .history({ verbose: true })
    .map(({ san, before, after }) => ({ san, before, after }));
  if (!moves.length) throw Error("Empty game");
  return {
    id,
    pgn,
    moves,
    white: h.White || "White",
    black: h.Black || "Black",
    result: h.Result || "*",
    opening: h.Opening || "Imported game",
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
export const puzzles: PuzzleItem[] = [
  {
    id: "mate",
    title: "Mate in one",
    fen: "6k1/5ppp/8/8/8/8/5PPP/3R2K1 w - - 0 1",
    solution: "Rd8#",
    hint: "Look at the back rank.",
  },
  {
    id: "piece",
    title: "Win a free piece",
    fen: "6k1/5ppp/8/3b4/8/2N5/5PPP/6K1 w - - 0 1",
    solution: "Nxd5",
    hint: "Which bishop is undefended?",
  },
];
export const lessons: OpeningLesson[] = [
  {
    title: "Italian Game",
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
    line: ["d4", "d5", "c4", "e6", "Nc3"],
    tips: [
      "Occupy the center.",
      "Black blocks further advance.",
      "Challenge the d5 pawn.",
      "Black reinforces d5.",
      "Increase the pressure on d5.",
    ],
  },
];
export type Library = { games: GameRecord[]; solved: string[] };
export interface Repository {
  load(): Promise<Library>;
  save(data: Library): Promise<void>;
}
export const initial: Library = { games: samples, solved: [] };
const key = "2win:v1";
export const repository: Repository = {
  async load() {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : initial;
  },
  async save(data) {
    localStorage.setItem(key, JSON.stringify(data));
  },
};

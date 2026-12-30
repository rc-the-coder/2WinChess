export type ReviewMove = {
  from?: string;
  to?: string;
  san: string;
  before: string;
  after: string;
  classification?:
    | "forced"
    | "book"
    | "best"
    | "great"
    | "brilliant"
    | "good"
    | "inaccuracy"
    | "mistake"
    | "blunder"
    | "miss";
};
export type GameRecord = {
  id: string;
  white: string;
  black: string;
  result: string;
  pgn: string;
  opening: string;
  eco?: string;
  moves: ReviewMove[];
};
export type PuzzleItem = {
  id: string;
  title: string;
  fen: string;
  solution: string;
  hint: string;
};
export type MissPuzzle = PuzzleItem & { gameId: string; ply: number };
export type OpeningLesson = {
  title: string;
  line: string[];
  tips: string[];
  plan: string;
  mistake: string;
};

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
export type Flair = { image: string; description: string };
export type Player = {
  name: string;
  country?: string;
  rating?: number;
  flair?: Flair;
};
export type Source = {
  verified: boolean;
  provider: "chesscom" | "lichess";
  externalId: string;
  url: string;
  contentHash: string;
  white?: Player;
  black?: Player;
  clocks?: number[];
  correspondence?: boolean;
  signature: string;
};
export type GameRecord = {
  source?: Source;
  whiteRating?: number;
  blackRating?: number;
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
  continuation?: string[];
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

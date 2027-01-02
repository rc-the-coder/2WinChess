export function linkKey(input: string) {
  const match = input
    .trim()
    .match(
      /^(?:https?:\/\/)?(?:www\.)?chess\.com\/(?:analysis\/)?(?:(?:game\/)?(live|daily)\/|game\/)(\d{1,20})(?:\/analysis)?\/?(?:[?#].*)?$/i,
    );
  if (!match) return;
  return (match[1]?.toLowerCase() ?? "live") + "-" + match[2];
}
export type External = {
  fen?: string;
  callback?: {
    moveList?: string;
    plyCount?: number;
    moveTimestamps?: string;
    pgn?: string;
    id?: number | string;
  };
  source?: import("../types/chess").Source;
  white?: {
    username: string;
    rating: number;
    country?: string;
    flair?: import("../types/chess").Flair;
  };
  black?: {
    username: string;
    rating: number;
    country?: string;
    flair?: import("../types/chess").Flair;
  };
  url: string;
  pgn: string;
  end_time: number;
  rules: string;
};

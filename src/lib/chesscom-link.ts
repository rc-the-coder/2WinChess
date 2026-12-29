export function linkKey(input: string) {
  return input
    .trim()
    .match(
      /^(?:https?:\/\/)?(?:www\.)?chess\.com\/(?:analysis\/)?(?:game\/)?(live|daily)\/(\d{1,20})(?:[/?#].*)?$/i,
    )
    ?.slice(1)
    .join("-")
    .toLowerCase();
}
export type External = {
  url: string;
  pgn: string;
  end_time: number;
  rules: string;
};

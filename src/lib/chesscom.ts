import { request } from "./account";
import { parseGame } from "./data";
import type { GameRecord } from "../types/chess";
import { linkKey, type External } from "./chesscom-link";
export async function resolveGameInput(
  input: string,
  games: GameRecord[],
  month?: string,
) {
  const value = input.trim();
  const key = linkKey(value);
  if (key) {
    const local = games.find(
      (g) =>
        g.id === "cc-" + key ||
        g.pgn.includes("chess.com/game/" + key.replace("-", "/") + '"'),
    );
    if (local) return [local];
  } else if (!/^[a-zA-Z0-9_-]{2,50}$/.test(value)) {
    if (/^https?:/i.test(value))
      throw Error("Use a Chess.com live or daily game URL.");
    try {
      return [parseGame(value, crypto.randomUUID())];
    } catch {
      throw Error("Enter one valid PGN with at least one move.");
    }
  }
  const data = await request<External[]>("chesscom", {
    link: key,
    username: key ? undefined : value.toLowerCase(),
    month,
  });
  const records: GameRecord[] = [];
  const existing = new Map(games.map((g) => [g.id, g]));
  for (const g of data) {
    const id = linkKey(g.url);
    if (!id || g.rules !== "chess" || !g.pgn) continue;
    try {
      records.push(existing.get("cc-" + id) ?? parseGame(g.pgn, "cc-" + id));
      if (records.length % 10 === 0)
        await new Promise((resolve) => setTimeout(resolve, 0));
    } catch {
      continue;
    }
  }
  if (!records.length)
    throw Error("No completed standard chess games found for this selection.");
  return records;
}

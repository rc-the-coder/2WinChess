import { gameLink } from "./game-link";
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
  if (/^lichess:[a-z][a-z0-9_-]{1,29}$/i.test(value)) {
    const data = await request<Pick<GameRecord, "id" | "pgn" | "source">[]>(
      "lichess",
      {
        username: value.slice(8).toLowerCase(),
      },
    );
    const games = data.flatMap(({ id, pgn, source }) => {
      try {
        return [parseGame(pgn, id, source)];
      } catch {
        return [];
      }
    });
    if (!games.length) throw Error("No readable Lichess games found.");
    return games;
  }

  if (
    /^(?:[a-z]+:\/\/|https?:|(?:www\.)?[\w-]+\.[a-z]{2,}(?:\/|$))/i.test(
      value,
    ) &&
    !/^\d+\./.test(value)
  ) {
    gameLink(value);
    const data = await request<Pick<GameRecord, "id" | "pgn" | "source">>(
      "import",
      {
        url: value,
      },
    );
    try {
      return [parseGame(data.pgn, data.id, data.source)];
    } catch {
      throw Error(
        "The export could not be read. Paste one standard PGN instead.",
      );
    }
  }
  if (!/^[a-zA-Z0-9_-]{2,50}$/.test(value)) {
    try {
      return [parseGame(value, crypto.randomUUID())];
    } catch {
      throw Error("Enter one valid PGN with at least one move.");
    }
  }
  const data = await request<External[]>("chesscom", {
    username: value.toLowerCase(),
    month,
  });
  const records: GameRecord[] = [];

  for (const g of data) {
    const id = linkKey(g.url);
    if (!id || g.rules !== "chess" || !g.pgn) continue;
    try {
      records.push(parseGame(g.pgn, "cc-" + id, g.source));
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

import { callbackPgn } from "./verify-game";
import {
  countryCode,
  chessFlair,
  chessSource,
  lichessSource,
} from "./provenance";
import { Chess } from "chess.js";
import { Problem } from "./session";
import { linkKey, type External } from "../lib/chesscom-link";
import { gameLink } from "../lib/game-link";

export async function download(
  url: string,
  signal: AbortSignal,
  accept = "application/json",
) {
  try {
    const response = await fetch(url, {
      signal,
      headers: {
        Accept: accept,
        "User-Agent":
          "2WinChess/1.0 " +
          (process.env.CHESSCOM_CONTACT ||
            "https://github.com/rc-the-coder/2WinChess"),
      },
      cache: "no-store",
      redirect: "error",
    });
    if (response.status === 429)
      throw new Problem(
        "Rate limited. Wait a minute before retrying or paste the PGN.",
        429,
      );
    if ([401, 403, 404, 410].includes(response.status))
      throw new Problem(
        "Game or study unavailable. It may be private or deleted. Check the link or paste a PGN you can access.",
        response.status,
      );
    if (!response.ok || !response.body)
      throw new Problem(
        "The provider could not export this game. Retry later or paste its PGN.",
        502,
      );
    const reader = response.body.getReader(),
      decoder = new TextDecoder();
    let text = "",
      bytes = 0;
    const limit = accept === "application/json" ? 32_000_000 : 4_000_000;
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > limit) {
        await reader.cancel();
        throw new Problem(
          "Export too large. Use a chapter link or paste one game.",
          413,
        );
      }
      text += decoder.decode(value, { stream: true });
    }
    return text + decoder.decode();
  } catch (e) {
    if (e instanceof Problem) throw e;
    if (signal.aborted || (e instanceof Error && e.name === "TimeoutError"))
      throw new Problem("Game import timed out. Retry or paste the PGN.", 504);
    throw new Problem(
      "Could not reach the game provider. Retry or paste the PGN.",
      502,
    );
  }
}
export async function publicJson(
  url: string,
  signal = AbortSignal.timeout(14000),
) {
  const text = await download(url, signal);
  try {
    return JSON.parse(text);
  } catch {
    throw new Problem(
      "Game metadata unavailable. Paste the PGN or sync the player's archive.",
      502,
    );
  }
}
export async function chessGame(
  key: string,
  signal: AbortSignal,
): Promise<External> {
  const match = /^(live|daily)-(\d{1,20})$/.exec(key);
  if (!match) throw new Problem("Invalid Chess.com game ID.");
  const [, kind, id] = match;
  const meta = await publicJson(
    "https://www.chess.com/callback/" + kind + "/game/" + id,
    signal,
  );
  const game = meta?.game ?? meta;
  const headers = game?.pgnHeaders ?? game?.headers;
  const end = Number(game?.endTime);
  if (game?.id != null && String(game.id) !== id)
    throw new Problem("Chess.com returned a different game. Check the link.");
  if (game?.isFinished === false)
    throw new Problem(
      "This game is still in progress. Try again after it finishes.",
    );
  // The public callback reports players separately from the PGN. Never
  // infer which player is White from the orientation of the game page.
  const players = [meta?.players?.top, meta?.players?.bottom];
  function player(color: string) {
    const p = players.find((p) => p?.color === color && !p.isContentHidden);
    if (!p || typeof p.username !== "string") return;
    return {
      username: p.username,
      rating: p.rating,
      country: countryCode(p.countryName),
      flair: chessFlair({
        image: p.flair?.images?.png,
        description: p.flair?.description,
      }),
    };
  }
  const identified = game?.isFinished === true && String(game.id) === id;
  function fallback(error: Problem): External {
    if (game?.type && game.type !== "chess") throw error;
    const pgn =
      typeof game?.pgn === "string" && game.pgn.trim()
        ? game.pgn
        : game?.isFinished === true && String(game.id) === id
          ? callbackPgn(game.moveList, game.plyCount, headers)
          : undefined;
    if (!pgn) throw error;
    const callback =
      identified && game.moveList && game.plyCount
        ? {
            id,
            moveList: game.moveList,
            plyCount: game.plyCount,
            moveTimestamps: game.moveTimestamps,
          }
        : undefined;
    return {
      url: "https://www.chess.com/game/" + kind + "/" + id,
      pgn,
      callback,
      white: identified ? player("white") : undefined,
      black: identified ? player("black") : undefined,
      rules: "chess",
      end_time: end || 0,
    };
  }
  const time = new Date(end < 1e12 ? end * 1000 : end);
  const when =
    end > 0 && Number.isFinite(time.getTime())
      ? time.toISOString()
      : (headers?.EndDate ?? headers?.UTCDate ?? headers?.Date);
  const user = String(headers?.White ?? "").toLowerCase(),
    month = String(when).slice(0, 7).replace(/[.-]/, "/");
  if (
    !/^[a-z0-9_-]{2,50}$/.test(user) ||
    !/^(19|20)\d\d\/(0[1-9]|1[0-2])$/.test(month)
  )
    return fallback(
      new Problem(
        "Game metadata unavailable. Sync the player's month or paste the PGN.",
      ),
    );
  let archive;
  try {
    archive = await publicJson(
      "https://api.chess.com/pub/player/" + user + "/games/" + month,
      signal,
    );
  } catch (error) {
    if (error instanceof Problem && [404, 429, 502, 504].includes(error.status))
      return fallback(error);
    throw error;
  }
  const result = archive?.games?.find(
    (g: External) => g.rules === "chess" && linkKey(g.url) === key,
  );
  if (!result?.pgn)
    return fallback(
      new Problem(
        "Chess.com hasn't published a playable PGN yet. Retry later or paste the PGN.",
        404,
      ),
    );
  function withPlayerDetails(side: "white" | "black") {
    const archived = result[side],
      live = player(side);
    if (
      !identified ||
      !archived ||
      !live ||
      archived.username.toLowerCase() !== live.username.toLowerCase()
    )
      return archived;
    return { ...archived, flair: live.flair, country: live.country };
  }
  return {
    ...result,
    white: withPlayerDetails("white"),
    black: withPlayerDetails("black"),
    callback: {
      id: game.id,
      moveTimestamps: game.moveTimestamps,
      moveList: game.moveList,
      plyCount: game.plyCount,
      pgn: game.pgn,
    },
  };
}
export async function importLink(value: string) {
  let source: ReturnType<typeof gameLink>;
  try {
    source = gameLink(value);
  } catch (e) {
    throw new Problem((e as Error).message);
  }
  const signal = AbortSignal.timeout(15000);
  const cc =
    source.source === "chesscom"
      ? await chessGame(source.key, signal)
      : undefined;
  const li =
    source.source === "lichess" && source.id.startsWith("li-")
      ? await publicJson(
          "https://lichess.org" +
            source.path +
            "?moves=true&pgnInJson=true&clocks=true&evals=false&comments=false",
          signal,
        )
      : undefined;
  if (
    li &&
    (li.id !== source.id.slice(3) ||
      typeof li.pgn !== "string" ||
      li.variant !== "standard")
  )
    throw new Problem("Expected a standard Lichess game.");
  const raw: string =
    cc?.pgn ??
    li?.pgn ??
    (source.source === "lichess"
      ? await download(
          "https://lichess.org" +
            source.path +
            "?clocks=false&evals=false&comments=false&variations=false",
          signal,
          "application/x-chess-pgn",
        )
      : "");
  const pgn = raw
    .replace(/^\uFEFF/, "")
    .replace(/\r\n?/g, "\n")
    .trim();
  const chapters =
    source.source === "lichess" && source.wholeStudy
      ? pgn.split(/\n\s*\n(?=\[Event ")/)
      : [pgn];
  for (const chapter of chapters.slice(0, 64)) {
    if (chapter.length > 200000)
      throw new Problem("Game too large. Paste a shorter PGN.", 413);
    try {
      const game = new Chess();
      game.loadPgn(chapter);
      if (game.history().length)
        return {
          id: source.id,
          pgn: chapter,
          source: cc
            ? chessSource({ ...cc, pgn: chapter })
            : li
              ? lichessSource({ ...li, pgn: chapter })
              : undefined,
        };
    } catch {
      continue;
    }
  }
  throw new Problem(
    "No playable standard chess moves found. Try a chapter link or paste the PGN.",
  );
}

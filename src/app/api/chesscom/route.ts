import {
  checkOrigin,
  required,
  db,
  Problem,
  failure,
} from "../../../server/session";
import { linkKey, type External } from "../../../lib/chesscom-link";
import { z } from "zod";
const handle = z.string().regex(/^[a-z0-9_-]{2,50}$/);
const date = z.string().regex(/^(19|20)\d\d-(0[1-9]|1[0-2])$/);
async function publicJson(url: string) {
  const r = await fetch(url, {
    headers: {
      "User-Agent":
        "2WinChess/1.0 " +
        (process.env.CHESSCOM_CONTACT ||
          "https://github.com/rc-the-coder/2WinChess"),
    },
    signal: AbortSignal.timeout(14000),
    redirect: "error",
    cache: "no-store",
  });
  if (!r.ok)
    throw new Problem(
      "Chess.com could not return this public game or archive. Check the handle, try later or paste its PGN.",
      502,
    );
  return r.json();
}
export async function POST(req: Request) {
  try {
    checkOrigin(req);
    const body = await req.json();
    let user: string, month: string;
    const link =
      body.link &&
      z
        .string()
        .regex(/^(live|daily)-\d{1,20}$/)
        .parse(body.link);
    if (link) {
      // The player archive needs a handle and month. Use only metadata from the public game.
      const [kind, id] = link.split("-");
      const meta = await publicJson(
        "https://www.chess.com/callback/" + kind + "/game/" + id,
      );
      const game = meta.game ?? meta;
      const headers = game.pgnHeaders ?? game.headers;
      const end = Number(game.endTime);
      const when =
        end > 0
          ? new Date(end < 1e12 ? end * 1000 : end).toISOString()
          : (headers?.EndDate ?? headers?.UTCDate ?? headers?.Date);
      if (!headers?.White || !when)
        throw new Problem(
          "Game metadata unavailable. Import its PGN or sync the player’s month first.",
        );
      user = handle.parse(headers.White.toLowerCase());
      month = date.parse(when.slice(0, 7).replace(".", "-"));
    } else {
      const p = await required();
      user = handle.parse(body.username);
      const [tracked] =
        await db()`select 1 from twin.tracked_chesscom_accounts where user_id=${p.user_id} and username_lower=${user}`;
      if (!tracked) throw new Problem("Track this handle first.");
      if (body.month) month = date.parse(body.month);
      else {
        const archives = await publicJson(
          "https://api.chess.com/pub/player/" + user + "/games/archives",
        );
        const latest = archives.archives?.at(-1);
        if (!latest) throw new Problem("No archives found.");
        month = date.parse(latest.slice(-7).replace("/", "-"));
      }
    }
    const archive = await publicJson(
      "https://api.chess.com/pub/player/" +
        user +
        "/games/" +
        month.replace("-", "/"),
    );
    const games: External[] = archive.games
      .filter(
        (g: External) =>
          g.rules === "chess" && (!link || linkKey(g.url) === link),
      )
      .sort((a: External, b: External) => b.end_time - a.end_time);
    if (!games.length)
      throw new Problem("No matching public game. Try a PGN instead.");
    return Response.json(
      games.map(({ url, pgn, end_time, rules }) => ({
        url,
        pgn,
        end_time,
        rules,
      })),
    );
  } catch (e) {
    return failure(e);
  }
}

import { chessSource } from "../../../server/provenance";
import { publicJson, chessGame } from "../../../server/game-import";
import {
  checkOrigin,
  required,
  db,
  Problem,
  failure,
} from "../../../server/session";
import { type External } from "../../../lib/chesscom-link";
import { z } from "zod";
const handle = z.string().regex(/^[a-z0-9_-]{2,50}$/);
const date = z.string().regex(/^(19|20)\d\d-(0[1-9]|1[0-2])$/);
export async function POST(req: Request) {
  try {
    checkOrigin(req);
    const body = await req.json();
    let month: string;
    const link =
      body.link &&
      z
        .string()
        .regex(/^(live|daily)-\d{1,20}$/)
        .parse(body.link);
    if (link) {
      const game = await chessGame(link, AbortSignal.timeout(15000));
      return Response.json([{ ...game, source: chessSource(game) }]);
    }
    const p = await required();
    const user = handle.parse(body.username);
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
    const archive = await publicJson(
      "https://api.chess.com/pub/player/" +
        user +
        "/games/" +
        month.replace("-", "/"),
    );
    const games: External[] = archive.games
      .filter((g: External) => g.rules === "chess")
      .sort((a: External, b: External) => b.end_time - a.end_time);
    if (!games.length)
      throw new Problem("No matching public game. Try a PGN instead.");
    return Response.json(
      games.map((g) => ({
        url: g.url,
        pgn: g.pgn,
        end_time: g.end_time,
        rules: g.rules,
        source: chessSource(g),
      })),
    );
  } catch (e) {
    return failure(e);
  }
}

import { lichessSource } from "../../../server/provenance";
import { z } from "zod";
import {
  checkOrigin,
  required,
  db,
  Problem,
  failure,
} from "../../../server/session";
import { download } from "../../../server/game-import";
export async function POST(req: Request) {
  try {
    checkOrigin(req);
    const p = await required(),
      name = z
        .string()
        .regex(/^[a-z][a-z0-9_-]{1,29}$/)
        .parse((await req.json()).username);
    const [tracked] =
      await db()`select 1 from twin.tracked_lichess_accounts where user_id=${p.user_id} and username_lower=${name}`;
    if (!tracked) throw new Problem("Track this Lichess handle first.");
    const text = await download(
      "https://lichess.org/api/games/user/" +
        name +
        "?max=20&finished=true&ongoing=false&moves=true&pgnInJson=true&clocks=false&evals=false",
      AbortSignal.timeout(15000),
      "application/x-ndjson",
    );
    const games = text.split("\n").flatMap((line) => {
      if (!line.trim()) return [];
      const game = JSON.parse(line);
      return game.variant === "standard" &&
        /^[a-zA-Z0-9]{8}$/.test(game.id) &&
        typeof game.pgn === "string"
        ? [{ id: "li-" + game.id, pgn: game.pgn, source: lichessSource(game) }]
        : [];
    });
    if (!games.length)
      throw new Problem(
        "No recent completed standard games for this Lichess player.",
      );
    return Response.json(games);
  } catch (e) {
    return failure(e);
  }
}

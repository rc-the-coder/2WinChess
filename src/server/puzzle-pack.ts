import { Chess } from "chess.js";
import { db, Problem } from "./session";
import { validated } from "./provenance";
export const packId = /^lichess:[A-Za-z0-9]{5,12}$/;
type Row = { puzzle_id: string; rating: number; themes: string[] };

async function targetRating(uid: string) {
  const sql = db();
  const rows = await sql`with handles as (
 select 'chesscom' as provider,username_lower from twin.tracked_chesscom_accounts where user_id=${uid} and is_primary
 union all select 'lichess',username_lower from twin.tracked_lichess_accounts where user_id=${uid} and is_primary
 )
 select id,pgn,source,username_lower from twin.games join handles on source->>'provider'=provider
 where user_id=${uid} and source->>'verified'='true' and username_lower in (lower(source->'white'->>'name'),lower(source->'black'->>'name'))
 order by created_at desc limit 5`;
  for (const row of rows) {
    const source = validated(row.id, row.pgn, row.source);
    if (!source?.verified) continue;
    for (const player of [source.white, source.black])
      if (player?.name.toLowerCase() === row.username_lower && player?.rating)
        return player.rating;
  }
  return 1200;
}
function summary(row: Row, filter = "") {
  const theme =
    filter ||
    row.themes.find(
      (t) =>
        ![
          "short",
          "long",
          "oneMove",
          "veryLong",
          "opening",
          "middlegame",
          "endgame",
          "advantage",
          "crushing",
          "equality",
        ].includes(t),
    ) ||
    row.themes[0] ||
    "Tactics";
  return {
    id: "lichess:" + row.puzzle_id,
    title:
      theme
        .replace(/([A-Z0-9])/g, " $1")
        .replace(/^./, (c) => c.toUpperCase()) +
      " #" +
      row.puzzle_id,
    theme,
    rating: row.rating,
  };
}
export async function packPage(
  uid: string,
  q: URLSearchParams,
  opened: string[],
) {
  const sql = db();
  const min = Number(q.get("minRating") ?? 0),
    max = Number(q.get("maxRating") ?? 4000),
    offset = Number(q.get("offset") ?? 0);
  const theme = q.get("theme") ?? "";
  if (
    ![min, max, offset].every(Number.isInteger) ||
    min < 0 ||
    max > 5000 ||
    min > max ||
    offset < 0 ||
    offset > 50000 ||
    !/^\w{0,64}$/.test(theme)
  )
    throw new Problem("Invalid theme, rating range or page.");
  const themes =
    await sql`select distinct unnest(themes) as theme from public.puzzles order by theme`;
  if (!themes.length) return;
  const target = await targetRating(uid);
  const rows = await sql<
    Row[]
  >`select puzzle_id,rating,themes from public.puzzles
 where rating between ${min} and ${max} ${theme ? sql`and themes @> array[${theme}]::text[]` : sql``}
 order by abs(rating-${target}::int),puzzle_id limit 41 offset ${offset}`;
  const ids = opened.filter((x) => packId.test(x)).map((x) => x.slice(8));
  const replays = ids.length
    ? await sql<
        Row[]
      >`select puzzle_id,rating,themes from public.puzzles where puzzle_id in ${sql(ids)}`
    : [];
  return {
    pack: true,
    items: rows.slice(0, 40).map((r) => summary(r, theme)),
    themes: themes.map((r) => r.theme),
    target,
    more: rows.length > 40,
    replays: replays.map((r) => summary(r)),
  };
}
export async function packItem(id: string) {
  if (!packId.test(id)) return;
  const [row] = await db()<
    (Row & { fen: string; moves: string })[]
  >`select * from public.puzzles where puzzle_id=${id.slice(8)}`;
  if (!row) return;
  try {
    const board = new Chess(row.fen);
    const [setup, ...line] = row.moves.split(" ");
    // Lichess FEN precedes the opponent's setup move.
    board.move(setup);
    const fen = board.fen();
    const [solution, ...continuation] = line.map((uci) => board.move(uci).san);
    if (!solution || continuation.length % 2) throw Error();
    return {
      ...summary(row),
      fen,
      solution,
      continuation,
      hint: "Look for forcing checks, captures or threats.",
    };
  } catch {
    throw new Problem("This puzzle has an invalid line. Choose another.", 422);
  }
}

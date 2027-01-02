import { createReadStream } from "node:fs";
import { Readable } from "node:stream";
import { Decompress } from "fzstd";
import { createInterface } from "node:readline";
import { createClient } from "@supabase/supabase-js";
import { Chess } from "chess.js";
import { accountConfig } from "../src/server/account-config.ts";

const official = "https://database.lichess.org/lichess_db_puzzle.csv.zst";
// Lichess uses plain fields without embedded commas. Map by header to tolerate
// additional columns (e.g. DailyDate) and reject malformed or shifted rows.
export async function curate(stream, send, limit = 25000) {
  if (!Number.isInteger(limit) || limit < 5 || limit > 50000)
    throw Error("Limit must be between 5 and 50000");
  const counts = [0, 0, 0, 0, 0],
    seen = new Set();
  const lines = createInterface({ input: stream, crlfDelay: Infinity });
  let header,
    batch = [];
  try {
    for await (const line of lines) {
      const values = line.split(",");
      if (!header) {
        header = values.map((v) => v.trim());
        for (const name of "PuzzleId FEN Moves Rating RatingDeviation Popularity NbPlays Themes GameUrl OpeningTags".split(
          " ",
        ))
          if (!header.includes(name)) throw Error("Missing column " + name);
        continue;
      }
      if (values.length !== header.length) continue;
      const field = (name) => values[header.indexOf(name)];
      const rating = Number(field("Rating")),
        nb_plays = Number(field("NbPlays")),
        popularity = Number(field("Popularity"));
      if (
        ![rating, nb_plays, popularity].every(Number.isInteger) ||
        rating <= 0 ||
        nb_plays < 500 ||
        popularity < 70
      )
        continue;
      const band = [1000, 1300, 1600, 1900, Infinity].findIndex(
        (bound) => rating < bound,
      );
      if (counts[band] >= Math.floor(limit / 5) + Number(band < limit % 5))
        continue;
      const puzzle_id = field("PuzzleId"),
        fen = field("FEN"),
        moves = field("Moves"),
        tokens = moves.split(" ");
      if (
        !/^[A-Za-z0-9]{5,12}$/.test(puzzle_id) ||
        seen.has(puzzle_id) ||
        tokens.length < 2 ||
        tokens.length % 2 !== 0
      )
        continue;
      try {
        const board = new Chess(fen);
        for (const uci of tokens) {
          if (!/^[a-h][1-8][a-h][1-8][qrbn]?$/.test(uci)) throw Error();
          const played = board.move({
            from: uci.slice(0, 2),
            to: uci.slice(2, 4),
            promotion: uci[4],
          });
          if (played.lan !== uci) throw Error();
        }
      } catch {
        continue;
      }
      const tags = (name) => field(name).split(" ").filter(Boolean);
      batch.push({
        puzzle_id,
        fen,
        moves,
        rating,
        rating_deviation: Number(field("RatingDeviation")) || null,
        nb_plays,
        popularity,
        themes: tags("Themes"),
        opening_tags: tags("OpeningTags"),
        game_url: field("GameUrl") || null,
        source: "lichess",
      });
      seen.add(puzzle_id);
      counts[band]++;
      if (batch.length >= 250) {
        await send(batch);
        batch = [];
      }
      if (seen.size >= limit) break;
    }
    if (batch.length) await send(batch);
    if (!seen.size) throw Error("No eligible puzzles");
    return { count: seen.size, bands: counts };
  } finally {
    lines.close();
    stream.destroy();
  }
}
export async function importPack(input, send, limit) {
  // The official dump uses skippable metadata and concatenated frames.
  async function* decompress() {
    let chunks = [];
    const decoder = new Decompress((chunk) => {
      if (chunk.length) chunks.push(Buffer.from(chunk));
    });
    for await (const b of input) {
      decoder.push(b);
      yield* chunks;
      chunks = [];
    }
    decoder.push(new Uint8Array(), true);
    yield* chunks;
  }
  try {
    return await curate(Readable.from(decompress()), send, limit);
  } finally {
    input.destroy();
  }
}
if (import.meta.main) {
  const { values: env } = accountConfig(process.env);
  const dry = process.argv.includes("--dry-run");
  const file = process.argv.slice(2).find((v) => !v.startsWith("--"));
  if (!file) throw Error("Specify lichess_db_puzzle.csv.zst or latest");
  if (!dry && (!env.SUPABASE_SECRET_KEY || !env.SUPABASE_URL))
    throw Error("Missing server Supabase credentials");
  const api = dry
    ? null
    : createClient(env.SUPABASE_URL, env.SUPABASE_SECRET_KEY, {
        auth: { persistSession: false, autoRefreshToken: false },
      });
  async function send(rows) {
    if (!api) return;
    const { error } = await api
      .from("puzzles")
      .upsert(rows, { onConflict: "puzzle_id" });
    if (error)
      throw Error("Puzzle upsert failed: " + error.code + " " + error.message);
  }
  async function download() {
    const response = await fetch(official, {
      headers: { "Accept-Encoding": "identity" },
    });
    if (!response.ok) throw Error("Download failed: " + response.status);
    return Readable.fromWeb(response.body);
  }
  const input = file === "latest" ? await download() : createReadStream(file);
  console.log(
    await importPack(input, send, Number(process.env.PUZZLE_LIMIT ?? 25000)),
  );
}

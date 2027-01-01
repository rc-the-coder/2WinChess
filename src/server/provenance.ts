import { verifyGame } from "./verify-game";
import { createHmac, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { hash, secret } from "./session";
import { linkKey, type External } from "../lib/chesscom-link";
import type { Source } from "../types/chess";
const key =
  process.env.GAME_SOURCE_SECRET ||
  process.env.SUPABASE_SECRET_KEY ||
  process.env.SUPABASE_SERVICE_ROLE_KEY ||
  process.env.DATABASE_URL ||
  secret();
const flairSchema = z.object({
  image: z
    .string()
    .max(300)
    .regex(
      /^https:\/\/images\.chesscomfiles\.com\/chess-flair\/(?:[a-z0-9_-]+\/)+[a-z0-9_-]+\.png$/i,
    ),
  description: z.string().trim().min(1).max(120),
});
export function chessFlair(value: unknown) {
  return flairSchema.safeParse(value).data;
}
const player = z.object({
  name: z.string().regex(/^[A-Za-z0-9_-]{1,50}$/),
  rating: z.number().int().positive().optional(),
  flair: flairSchema.optional(),
});
const schema = z.object({
  verified: z.boolean(),
  provider: z.enum(["chesscom", "lichess"]),
  externalId: z.string(),
  url: z.string(),
  contentHash: z.string(),
  white: player.optional(),
  black: player.optional(),
});
function sign(id: string, source: Omit<Source, "signature">) {
  const fields = schema.parse(source);
  return {
    ...fields,
    signature: createHmac("sha256", key)
      .update(JSON.stringify(["2win:game:v2", id, fields]))
      .digest("hex"),
  };
}
export function validated(id: string, pgn: string, input: unknown) {
  const parsed = schema
    .extend({ signature: z.string().regex(/^[a-f0-9]{64}$/) })
    .safeParse(input);
  if (!parsed.success || parsed.data.contentHash !== hash(pgn)) return;
  const expected = sign(id, parsed.data);
  if (
    timingSafeEqual(
      Buffer.from(expected.signature),
      Buffer.from(parsed.data.signature),
    )
  )
    return expected;
}
function identity(name?: string, rating?: number, flair?: unknown) {
  return player.safeParse({ name, rating, flair: chessFlair(flair) }).data;
}
export function chessSource(g: External) {
  const externalId = linkKey(g.url);
  if (!externalId || !g.pgn) return;
  const white = identity(g.white?.username, g.white?.rating, g.white?.flair),
    black = identity(g.black?.username, g.black?.rating, g.black?.flair);
  return sign("cc-" + externalId, {
    verified: verifyGame(g.pgn, white, black, {
      provider: "chesscom",
      externalId,
      callback: g.callback,
      fen: g.fen,
    }),
    provider: "chesscom",
    externalId,
    url: "https://www.chess.com/game/" + externalId.replace("-", "/"),
    contentHash: hash(g.pgn),
    white,
    black,
  });
}
type Side = { user?: { name?: string }; rating?: number };
export function lichessSource(game: {
  id: string;
  pgn: string;
  moves?: string;
  players?: { white?: Side; black?: Side };
  source?: string;
}) {
  const { white, black } = game.players ?? {};
  const imported = game.source === "import" || game.source === "imported";
  const w = imported ? undefined : identity(white?.user?.name, white?.rating),
    b = imported ? undefined : identity(black?.user?.name, black?.rating);
  return sign("li-" + game.id, {
    verified: verifyGame(game.pgn, w, b, {
      provider: "lichess",
      externalId: game.id,
      moves: game.moves,
    }),
    provider: "lichess",
    externalId: game.id,
    url: "https://lichess.org/" + game.id,
    contentHash: hash(game.pgn),
    white: w,
    black: b,
  });
}

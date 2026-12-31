import { validated } from "../../../server/provenance";
import { starter } from "../../../lib/starter";
import { puzzles } from "../../../lib/puzzles";
import { z } from "zod";
import {
  checkOrigin,
  db,
  failure,
  required,
  Problem,
} from "../../../server/session";
const id = z.string().regex(/^[a-zA-Z0-9_:-]{1,160}$/);
const patch = z.object({
  ownerKey: z.string(),
  guestProgress: z.boolean().optional(),
  games: z
    .array(
      z.object({
        id,
        source: z.unknown().optional(),
        pgn: z.string().max(200000),
      }),
    )
    .max(100)
    .default([]),
  misses: z
    .array(
      z.object({
        id: id.refine((v) => !puzzles.some((p) => p.id === v)),
        gameId: id,
        ply: z.number().int(),
        title: z.string(),
        fen: z.string(),
        solution: z.string(),
        hint: z.string(),
      }),
    )
    .max(100)
    .default([]),
  solved: z.array(id).default([]),
});
export async function GET() {
  try {
    const { user_id: uid, preferences } = await required(),
      sql = db();
    const games =
      await sql`select id,pgn,source from twin.games where user_id=${uid} order by created_at desc`;
    const misses =
      await sql`select puzzle from twin.misses where user_id=${uid} order by saved_order desc limit ${preferences.premium === true ? 25 : 5}`;
    const solved = await sql`select id from twin.solved where user_id=${uid}`;
    return Response.json(
      {
        ownerKey: "user:" + uid,
        games: games.map((g) => ({
          ...g,
          source: validated(g.id, g.pgn, g.source),
        })),
        misses: misses.map((m) => m.puzzle),
        solved: solved.map((s) => s.id),
      },
      { headers: { "Cache-Control": "private,no-store" } },
    );
  } catch (e) {
    return failure(e);
  }
}
export async function POST(req: Request) {
  try {
    checkOrigin(req);
    const { user_id: uid, preferences } = await required();
    const data = patch.parse(await req.json());
    if (data.ownerKey !== "user:" + uid)
      throw new Problem("Account changed. Reload this page.", 409);
    await db().begin(async (tx) => {
      if (data.games.length)
        await tx`insert into twin.games ${tx(data.games.map((g) => ({ ...g, source: tx.json(validated(g.id, g.pgn, g.source) ?? null), user_id: uid })))} on conflict(user_id,id) do update set pgn=excluded.pgn,source=excluded.source where excluded.source->>'signature' is not null`;
      if (data.misses.length)
        await tx`insert into twin.misses ${tx(data.misses.map((m) => ({ id: m.id, user_id: uid, puzzle: tx.json(m) })))} on conflict do nothing`;
      if (data.solved.length) {
        const recent =
          await tx`select id from twin.misses where user_id=${uid} order by saved_order desc limit ${preferences.premium === true ? 25 : 5}`;
        const allowed = new Set(recent.map((m) => m.id));
        // Import only public starter progress. This never unlocks a puzzle position.
        if (data.guestProgress) for (const id of starter) allowed.add(id);
        if (preferences.premium === true) {
          for (const p of puzzles) allowed.add(p.id);
        } else {
          const claimed =
            await tx`select unnest(opened) as puzzle_id from twin.puzzle_days where user_id=${uid} and day=(now() at time zone 'UTC')::date`;
          for (const row of claimed) allowed.add(row.puzzle_id);
        }
        if (data.solved.some((id) => !allowed.has(id)))
          throw new Problem(
            "Open the puzzle first or choose a recent Miss.",
            403,
          );
      }
      if (data.solved.length)
        await tx`insert into twin.solved ${tx(data.solved.map((id) => ({ id, user_id: uid })))} on conflict do nothing`;
    });
    return Response.json({ ok: true });
  } catch (e) {
    return failure(e);
  }
}

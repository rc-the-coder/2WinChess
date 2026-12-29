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
  games: z
    .array(z.object({ id, pgn: z.string().max(200000) }))
    .max(100)
    .default([]),
  misses: z
    .array(
      z.object({
        id,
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
    const { user_id: uid } = await required(),
      sql = db();
    const games =
      await sql`select id,pgn from twin.games where user_id=${uid} order by created_at desc`;
    const misses =
      await sql`select puzzle from twin.misses where user_id=${uid}`;
    const solved = await sql`select id from twin.solved where user_id=${uid}`;
    return Response.json(
      {
        ownerKey: "user:" + uid,
        games,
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
    const { user_id: uid } = await required();
    const data = patch.parse(await req.json());
    if (data.ownerKey !== "user:" + uid)
      throw new Problem("Account changed. Reload this page.", 409);
    await db().begin(async (tx) => {
      if (data.games.length)
        await tx`insert into twin.games ${tx(data.games.map((g) => ({ ...g, user_id: uid })))} on conflict do nothing`;
      if (data.misses.length)
        await tx`insert into twin.misses ${tx(data.misses.map((m) => ({ id: m.id, user_id: uid, puzzle: tx.json(m) })))} on conflict do nothing`;
      if (data.solved.length)
        await tx`insert into twin.solved ${tx(data.solved.map((id) => ({ id, user_id: uid })))} on conflict do nothing`;
    });
    return Response.json({ ok: true });
  } catch (e) {
    return failure(e);
  }
}

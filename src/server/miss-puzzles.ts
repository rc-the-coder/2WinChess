import type { TransactionSql } from "postgres";
import { z } from "zod";
import { db } from "./session";
import type { MissPuzzle } from "../types/chess";
import { puzzles } from "../lib/puzzles";

export const recordId = z.string().regex(/^[a-zA-Z0-9_:-]{1,160}$/);
export const missBatch = z
  .array(
    z.object({
      id: recordId.refine(
        (id) => !id.startsWith("lichess:") && !puzzles.some((p) => p.id === id),
      ),
      gameId: recordId,
      ply: z.number().int().positive(),
      title: z.string().max(512),
      fen: z.string().max(160),
      solution: z.string().max(40),
      hint: z.string().max(512),
    }),
  )
  .max(100);

// Both endpoints share this transaction. Lock the account before reading its
// slots, including when two requests race to create the first row of a day.
export async function missSet(
  tx: TransactionSql,
  uid: string,
  incoming: MissPuzzle[] = [],
) {
  const [profile] =
    await tx`select preferences,(now() at time zone 'UTC')::date::text as day from twin.profiles where user_id=${uid} for update`;
  const premium = profile.preferences.premium === true;
  const day = profile.day as string;
  const [row] = premium
    ? []
    : await tx`select ids from twin.miss_days where user_id=${uid} and day=${day}::date`;
  const ids: string[] = row?.ids ?? [];
  const capacity = premium ? incoming.length : 5 - ids.length;
  if (incoming.length && capacity > 0) {
    // Inputs are chronological. Preserve existing slots and take the newest
    // distinct items in this batch, ignoring duplicates without spending a slot.
    const fresh = [
      ...new Map(
        [...incoming]
          .reverse()
          .filter((m) => !ids.includes(m.id))
          .map((m) => [m.id, m]),
      ).values(),
    ].slice(0, capacity);
    if (fresh.length) {
      await tx`insert into twin.misses ${tx([...fresh].reverse().map((m) => ({ user_id: uid, id: m.id, puzzle: tx.json({ ...m }) })))} on conflict do nothing`;
      if (!premium) {
        ids.unshift(...fresh.map((m) => m.id));
        await tx`insert into twin.miss_days(user_id,day,ids) values(${uid},${day}::date,array(select jsonb_array_elements_text(${tx.json(ids)}::jsonb))) on conflict(user_id,day) do update set ids=excluded.ids`;
      }
    }
  }
  const rows = premium
    ? await tx`select puzzle from twin.misses where user_id=${uid} order by saved_order desc limit 25`
    : ids.length
      ? await tx`select puzzle from twin.misses where user_id=${uid} and id in ${tx(ids)} order by array_position(array(select jsonb_array_elements_text(${tx.json(ids)}::jsonb)),id)`
      : [];
  return {
    missDay: day,
    locked: !premium && ids.length === 5,
    misses: rows.map((r) => r.puzzle as MissPuzzle),
  };
}
export function readMisses(uid: string, incoming?: MissPuzzle[]) {
  return db().begin((tx) => missSet(tx, uid, incoming));
}

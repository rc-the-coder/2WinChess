import {
  checkOrigin,
  current,
  db,
  Problem,
  failure,
} from "../../../server/session";
import { puzzles } from "../../../lib/puzzles";
import { starter } from "../../../lib/starter";
async function access(id?: string) {
  const user = await current();
  const catalog = user ? puzzles : puzzles.filter((p) => starter.has(p.id));
  const item = catalog.find((p) => p.id === id);
  if (id !== undefined && !item)
    throw new Problem("Puzzle unavailable. Refresh your session.", 404);
  const items = catalog.map(({ id, title, rating, theme }) => ({
    id,
    title,
    rating,
    theme,
  }));
  const usage =
    !user || user.preferences?.premium === true
      ? { remaining: null, opened: [], guest: !user }
      : await daily(user.user_id, item?.id);
  return Response.json(
    { items, item, ...usage },
    { headers: { "Cache-Control": "private, no-store" } },
  );
}
export async function GET() {
  try {
    return await access();
  } catch (e) {
    return failure(e);
  }
}
export async function POST(req: Request) {
  try {
    checkOrigin(req);
    const { id } = await req.json();
    if (typeof id !== "string") throw new Problem("Choose a puzzle.");
    return await access(id);
  } catch (e) {
    return failure(e);
  }
}

async function daily(uid: string, id?: string) {
  const sql = db();
  // The unique user/day row serializes concurrent claims, including the last slot.
  const [row] = id
    ? await sql`
insert into twin.puzzle_days as d (user_id,day,opened)
values(${uid},(now() at time zone 'UTC')::date,array[${id}]::text[])
on conflict(user_id,day) do update
set opened=case when d.opened @> excluded.opened then d.opened else d.opened || excluded.opened end
where d.opened @> excluded.opened or cardinality(d.opened)<5
returning opened`
    : await sql`select opened from twin.puzzle_days where user_id=${uid} and day=(now() at time zone 'UTC')::date`;
  if (id && !row)
    throw new Problem(
      "Daily limit reached. Retry an opened puzzle or return at 00:00 UTC.",
      429,
    );
  const opened: string[] = row?.opened ?? [];
  return { remaining: 5 - opened.length, opened, guest: false };
}

import {
  checkOrigin,
  failure,
  Problem,
  required,
} from "../../../server/session";
import { readMisses, missBatch } from "../../../server/miss-puzzles";
const headers = { "Cache-Control": "private,no-store" };
export async function GET() {
  try {
    return Response.json(await readMisses((await required()).user_id), {
      headers,
    });
  } catch (e) {
    return failure(e);
  }
}
export async function POST(req: Request) {
  try {
    checkOrigin(req);
    const { user_id: uid } = await required();
    const body = await req.json();
    if (body.ownerKey !== "user:" + uid)
      throw new Problem("Account changed. Reload this page.", 409);
    const incoming = missBatch.parse(body.misses);
    const set = await readMisses(uid, incoming);
    const overflow = incoming.some(
      (m) => !set.misses.some((x) => x.id === m.id),
    );
    return Response.json(
      { ...set, upgrade: set.locked && overflow ? "/premium" : undefined },
      { headers },
    );
  } catch (e) {
    return failure(e);
  }
}

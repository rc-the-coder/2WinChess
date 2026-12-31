import { validated } from "../../../server/provenance";
import { checkOrigin, Problem, failure } from "../../../server/session";
import { importLink } from "../../../server/game-import";
export async function POST(req: Request) {
  try {
    checkOrigin(req);
    const body = await req.json().catch(() => null);
    if (Array.isArray(body?.check) && body.check.length <= 20)
      return Response.json(
        body.check.map((g: { id: string; pgn: string; source: unknown }) =>
          typeof g.pgn === "string" ? validated(g.id, g.pgn, g.source) : null,
        ),
      );
    if (typeof body?.url !== "string")
      throw new Problem("Enter a valid game URL.");
    return Response.json(await importLink(body.url));
  } catch (e) {
    return failure(e);
  }
}

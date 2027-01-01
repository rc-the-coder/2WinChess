import { NextRequest } from "next/server";
export async function GET(req: NextRequest) {
  const params = req.nextUrl.searchParams,
    name = params.get("name") ?? "",
    platform = params.get("provider");
  const fallback = () =>
    new Response(null, {
      status: 204,
      headers: { "Cache-Control": "public,max-age=900" },
    });
  if (
    !/^[a-z0-9_-]{1,50}$/i.test(name) ||
    !["chesscom", "lichess"].includes(platform ?? "")
  )
    return new Response(null, { status: 400 });
  try {
    const options = {
      next: { revalidate: 86400 },
      redirect: "error" as const,
      signal: AbortSignal.timeout(4000),
    };
    const profile = await fetch(
      (platform === "chesscom"
        ? "https://api.chess.com/pub/player/"
        : "https://lichess.org/api/user/") + name.toLowerCase(),
      options,
    );
    if (!profile.ok) return fallback();
    const data = await profile.json();
    const url = new URL(data.avatar ?? data.profile?.image);
    if (
      url.protocol !== "https:" ||
      url.port ||
      url.username ||
      url.password ||
      ![
        "images.chesscomfiles.com",
        "images.chess.com",
        "lichess1.org",
        "image.lichess1.org",
      ].includes(url.hostname)
    )
      return fallback();
    const image = await fetch(url, options);
    const mime = image.headers.get("content-type") ?? "";
    if (
      !image.ok ||
      !/^image\/(png|jpeg|webp|gif)$/.test(mime) ||
      Number(image.headers.get("content-length")) > 1500000
    )
      return fallback();
    const bytes = await image.arrayBuffer();
    if (bytes.byteLength > 1500000) return fallback();
    return new Response(bytes, {
      headers: {
        "Content-Type": mime,
        "Cache-Control": "public,max-age=86400",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch {
    return fallback();
  }
}

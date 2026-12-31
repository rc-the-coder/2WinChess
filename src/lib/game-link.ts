import { linkKey } from "./chesscom-link";
export function gameLink(raw: string) {
  const value = raw.trim();
  const invalid =
    "Invalid game URL. Copy the full link to a game or study chapter.";
  if (value.length > 2048 || /[\\\s]/.test(value)) throw Error(invalid);
  let url: URL;
  try {
    url = new URL(/^https?:\/\//i.test(value) ? value : "https://" + value);
  } catch {
    throw Error(invalid);
  }
  if (url.username || url.password || url.port) throw Error(invalid);
  const host = url.hostname.replace(/^www\./, "");
  const path = url.pathname.replace(/\/$/, "");
  if (host === "chess.com") {
    const key = linkKey("https://chess.com" + path);
    if (!key)
      throw Error(
        "Use a Chess.com game link with a numeric ID, such as chess.com/game/123456.",
      );
    return { source: "chesscom" as const, id: "cc-" + key, key };
  }
  if (host !== "lichess.org")
    throw Error("Unsupported host. Use lichess.org or chess.com.");
  const study =
    /^\/(?:api\/)?study\/([A-Za-z0-9]{8})(?:\/([A-Za-z0-9]{8}))?(?:\.pgn)?$/.exec(
      path,
    );
  if (study) {
    const [, id, chapter] = study;
    return {
      source: "lichess" as const,
      id: "study-" + id + (chapter ? "-" + chapter : ""),
      path: "/api/study/" + id + (chapter ? "/" + chapter : "") + ".pgn",
      wholeStudy: !chapter,
    };
  }
  const game =
    /^\/(?:game\/export\/|embed\/)?([A-Za-z0-9]{8})(?:[A-Za-z0-9]{4})?(?:\/(?:white|black)|\.pgn)?$/.exec(
      path,
    );
  if (!game) throw Error(invalid);
  return {
    source: "lichess" as const,
    id: "li-" + game[1],
    path: "/game/export/" + game[1],
    wholeStudy: false,
  };
}

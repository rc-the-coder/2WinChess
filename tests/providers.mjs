// Preloaded only in the separate integration test server, never by the app.
const live = globalThis.fetch;
globalThis.fetch = async (input, init) => {
  const url = typeof input === "string" ? input : (input.url ?? input.href);
  if (url === "https://api.resend.com/emails") {
    return live("http://127.0.0.1:3434/mail", {
      method: "POST",
      body: init.body,
    });
  }
  if (url.startsWith("https://www.chess.com/callback/"))
    return Response.json({
      game: { pgnHeaders: { White: "tester", Date: "2025.01.12" } },
    });
  if (url.endsWith("/tester/games/archives"))
    return Response.json({
      archives: ["https://api.chess.com/pub/player/tester/games/2025/01"],
    });
  if (url.endsWith("/tester/games/2025/01"))
    return Response.json({
      games: [123, 124].map((n) => ({
        url: "https://www.chess.com/game/live/" + n,
        pgn: '[White "tester"]\\n\\n1. e4 e5 *'.replaceAll("\\n", "\n"),
        rules: "chess",
        end_time: n,
      })),
    });
  return live(input, init);
};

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

  if (url.startsWith("https://lichess.org/")) {
    const path = new URL(url).pathname;
    if (path === "/game/export/AbCd1234")
      return Response.json({
        id: "AbCd1234",
        variant: "standard",
        moves: "d4 d5", clocks: [5942, 5803],
        players: {
          white: { user: { name: "ActualWhite" }, rating: 1600 },
          black: { user: { name: "ActualBlack" }, rating: 1650 },
        },
        pgn: '[White "Fake"]\n[WhiteElo "9999"]\n\n1. d4 d5 *',
      });
    if (path.startsWith("/api/user/")) return new Response("", { status: 404 });
    if (path === "/api/games/user/tester")
      return new Response(
        JSON.stringify({
          id: "AbCd1234",
          variant: "standard",
          moves: "d4 d5", clocks: [5942, 5803],
          players: {
            white: { user: { name: "ActualWhite" }, rating: 1600 },
            black: { user: { name: "ActualBlack" }, rating: 1650 },
          },
          pgn: "1. d4 d5 *",
        }),
      );
    if (path.endsWith("Slow0001"))
      throw new DOMException("Slow", "TimeoutError");
    if (path.endsWith("Rate0001")) return new Response("", { status: 429 });
    if (path.endsWith("Priv0001")) return new Response("", { status: 403 });
    if (
      ![
        "/game/export/AbCd1234",
        "/api/study/AbCd1234.pgn",
        "/api/study/AbCd1234/Chapter1.pgn",
      ].includes(path)
    )
      return new Response("", { status: 404 });
    const chapter = '[Event "Training"]\n\n1. d4 d5 *';
    return new Response(
      path.endsWith("AbCd1234.pgn")
        ? chapter + '\n\n[Event "Second"]\n\n1. c4 *'
        : chapter,
    );
  }
  if (url === "https://www.chess.com/callback/daily/game/456")
    return Response.json({ game: { pgn: "1. c4 e5 *" } });
  if (/callback\/live\/game\/12[56789]$/.test(url)) {
    const id = Number(url.split("/").pop());
    return Response.json({
      players:
        id >= 128
          ? {
              top: {
                color: "black",
                username: "other",
                rating: 826,
                countryName: "United States",
                flair: {
                  description: "Brilliant!!",
                  images: {
                    png: "https://images.chesscomfiles.com/chess-flair/chess/brilliant.png",
                  },
                },
              },
              bottom: {
                color: "white",
                username: "tester",
                rating: 814,
                countryName: "Canada",
                flair: {
                  description: "Bad",
                  images: { png: "https://example.org/avatar.png" },
                },
              },
            }
          : undefined,
      game: {
        id,
        type: "chess",
        isFinished: id !== 127,
        moveList: id === 126 ? "mC00" : "mC0K",
        plyCount: 2,
        moveTimestamps: "5942,5803",
        pgnHeaders: {
          White: "tester",
          WhiteElo: id === 129 ? 2800 : 814,
          BlackElo: 826,
          Black: "other",
          Date: "2025.01.12",
          Result: "1-0",
        },
      },
    });
  }
  if (url.startsWith("https://www.chess.com/callback/"))
    return Response.json({
      game: {
        endTime: 1736640000,
        moveList: url.endsWith("/123") ? "lBZJ" : "mC0K",
        plyCount: 2,
        pgnHeaders: { White: "tester", Date: "2025.01.12" },
      },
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
        fen: "rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2",
        white: { username: "Tester", rating: 1500 },
        black: { username: "Opponent", rating: 1400 },
        rules: "chess",
        end_time: n,
      })),
    });
  return live(input, init);
};

# 2WinChess

Next.js App Router, TypeScript, chess.js and react-chessboard. Developed with Node 24.

Run `npm ci` and `npm run dev`, then open http://localhost:3000.
Run `npm run build` before `npm start` or `npm test`. The Playwright suite uses local Chrome and port 3412.

## Deployment

Use Vercel’s Next.js preset and `npm run build`. Guest mode works without keys. The prebuild and predev scripts copy the single-threaded Stockfish 19 lite worker, WASM and GPL license into public/engine. Generated files are ignored by Git.

[Stockfish.js source and build instructions](https://github.com/nmrugg/stockfish.js) · [Engine license](/engine/Copying.txt)

## Enable accounts

1. Create a Supabase project. Enable email/password and set the Auth site URL to your app. Configure confirmation email delivery if using email verification.
2. Run [001_accounts.sql](supabase/001_accounts.sql) once in the Supabase SQL editor, then [002_preferences.sql](supabase/002_preferences.sql). Existing installations only need the second migration. Keep the `twin` schema private. The Next.js server accesses it using the database connection. Do not expose it through the Data API.
3. Copy [the template](.env.example) into the ignored `.env.local` if needed. Fill in `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY` and `DATABASE_URL` (Supabase transaction pooler URI with the password URL-encoded). Use server variables with the same names on Vercel. Keep credentials out of Git and client bundles.
4. For optional email codes, configure `RESEND_API_KEY` and a verified sender in `RESEND_FROM`. Restart Next.js or redeploy. Use **Profile → Enable email 2FA**. Keep delivery configured while any account requires it.
5. The server checks the password with Supabase. Supabase tokens stay server-side. Private data requires a separate opaque, HTTP-only app cookie with a 14-day lifetime. When enabled, the app verifies an email code before creating this session. Codes expire in ten minutes with five attempts and a one-minute send cooldown. Changing the setting requires a code and revokes existing sessions. Use HTTPS outside localhost.

## Library and Chess.com

Guest IDs live in localStorage. Guest history and progress live in IndexedDB. The old `2win:v1` library imports on first use. After signing in, use **Profile → Move guest history and progress** to merge once, clear the guest library and rotate its ID. Import only your own data on a shared device. The demo games and example miss are synthetic. The puzzle and lesson catalogs are shared. Puzzle ratings are curated estimates. Revealing a solution does not count as solving it. The opening explorer groups reviewed games by detected ECO and name and links to each source game.

Track one or more public usernames in Profile. Choose a month or leave it blank for the latest available archive. **Sync & review** saves completed standard chess games and opens the newest. Sync is manual and deduplicates by game ID. Other accounts can track the same handle. Untracking keeps previously imported games.

**Import PGN** also accepts a tracked username or Chess.com game link. Links check the current library first. Unseen links rely on public game metadata from an undocumented Chess.com callback to locate the month, then fetch the [public player archive](https://support.chess.com/en/articles/9650547-published-data-api). When metadata is restricted or unavailable, paste PGN or sync the relevant month. 2WinChess is independent of Chess.com.

## Customization and demos

Open the account menu and choose **Customize** for a live preview of Classic or Facet pieces, four board themes, three Web Audio sound packs and mute. Guests save settings on this browser. Signed-in profiles sync preferences through the account API. The navbar speaker also toggles sound.

The dashboard waits for the current library to load. Use **Try a demo** or open [demo review](http://localhost:3000/review?demo=1) to explore the sample games. Regular history and stats exclude demo fixtures.

## Review

Stockfish 19 lite analyzes the selected ply, neighbors, then remaining positions locally with three variations. The [engine entitlement](src/lib/engine-tier.ts) defaults to depth 18 and allows depths 18–20. The Premium dialog previews locked depths 21–22, cloud analysis and a planned engine placeholder. There is no active premium service or checkout. Scores use White’s perspective. Each owner has a 1,024-position LRU cache keyed by FEN (excluding fullmove number) and target depth. IndexedDB stores evaluations. Move ratings are memoized per outgoing move and recomputed on reload. Pruning scratch variations after the 15-branch threshold leaves analysis intact. Branches last until you leave the game. Missing assets show unranked legal moves.

Best move arrows use the top engine line. Attack arrows show legal captures. Fork arrows require two viable non-pawn targets after checking legal exchanges and available Stockfish lines. A direct check counts as one forcing threat. When there is no current fork, the board can preview one fork setup. Best-move and mate arrows take priority at shared destinations. Checkmate threat arrows show immediate mates and, when passing would be legal, mates the opponent could play if given a free turn.

The [rating heuristics](src/lib/ratings.ts) use 9 Stunning, 8 Critical, 7 Best, 6 Excellent, 5 Solid, 4 Opening, 3 Inaccuracy, 2b Miss, 2 Mistake and 1 Awful. A single legal reply is Forced before any engine comparison. Forced replies are excluded from accuracy and retries. A best check-blocking move preserving mate is Critical unless the best defence accepts a verified net sacrifice. Decoy lines must newly reveal mate from below +4.00 for the mover or gain at least 20 percentage points into a decisive advantage. Delaying mate by one move earns Inaccuracy, longer delays earn Mistake. Losing a forced mate triggers a Miss. An engine-best move cannot earn Awful. For other moves, Awful requires losing at least 22 percentage points of estimated win probability using a logistic curve with a 250 cp scale. A forced mate counts as 100% for the winning side. Other missed wins require at least +1.80 for the mover, a loss of at least 1.50 and a resulting advantage below 0.60. The remaining loss thresholds are 0.20, 0.55 and 1.20, with losses below three probability points treated as Excellent. Ratings use the same reached depth on both sides of each move, except exact terminal scores. The review waits for a matching pass when depths differ. Mainline Miss, Mistake and Awful ratings become retry puzzles when the engine supplies a legal alternative. The review move bar follows the selected ply. Hype FX adds a green twinkle for Best and three muted-blue sparks with a soft chime for Critical. Only Stunning dims the board, with a lightning-blue slash, slight zoom and bass hit. Disable Hype FX in review to skip these effects. Every rated move shows its icon on the destination square. Click Replay FX or the active move to replay a spotlight. Review spotlights follow Hype FX even when device reduced motion is enabled. Optional public/sounds/stunningRiser.mp3 and stunningBass.mp3 files are detected at build time. A missing bass clip uses the built-in bass hit. The riser is optional. Labels are estimates and may change with the engine or depth.

Opening positions come from the [Lichess chess-openings CC0 tables](https://github.com/lichess-org/chess-openings). Run `node scripts/openings.mjs` to rebuild the ECO index from the five bundled TSVs.

## Checks

After building, run `npm test` for Chrome tests and `npm run test:accounts` for an isolated local PostgreSQL integration run on ports 3433–3435. The latter exercises the actual SQL migration, sessions, guest migration, OTP gating, account isolation, tracking and sync with simulated external services. It uses no real accounts or emails.


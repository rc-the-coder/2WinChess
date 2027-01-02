# 2WinChess

Next.js App Router, TypeScript, chess.js and react-chessboard. Developed with Node 24.

Run `npm ci` and `npm run dev`, then open http://localhost:3000.
Run `npm run build` before `npm start` or `npm test`. The Playwright suite uses local Chrome and port 3412.

## Deployment

Use Vercel’s Next.js preset and `npm run build`. Guest mode works without keys. The prebuild and predev scripts copy the single-threaded Stockfish 19 lite worker, WASM and GPL license into public/engine. Generated files are ignored by Git.

[Stockfish.js source and build instructions](https://github.com/nmrugg/stockfish.js) · [Engine license](/engine/Copying.txt)

## Enable accounts

1. Create a Supabase project. Enable email/password and set the Auth site URL to your app. Use the Resend signup flow below. Disable public self-registration in Supabase Auth to prevent bypassing this flow through the public Auth API. The server creates verified accounts with the admin API.
2. Run [001_accounts.sql](supabase/001_accounts.sql) once in the Supabase SQL editor, then [002_preferences.sql](supabase/002_preferences.sql) and [003_training.sql](supabase/003_training.sql). Then run [004_verification.sql](supabase/004_verification.sql) and [005_puzzle_pack.sql](supabase/005_puzzle_pack.sql). Apply only migrations you have not run yet. Legacy misses lack timestamps, so their initial order is approximate. Keep the `twin` schema private. The Next.js server accesses it using the database connection. Do not expose it through the Data API.
3. Copy [the template](.env.example) into the ignored `.env.local` if needed. Fill in `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY` and `DATABASE_URL` (Supabase transaction pooler URI with the password URL-encoded). Use server variables with the same names on Vercel. The public URL and publishable key also accept the NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY aliases or a legacy anon key. Only public values belong in those fields. Keep the database URI, any service keys and Resend credentials server-only. Set SUPABASE_SECRET_KEY on the server for account creation. SUPABASE_SERVICE_ROLE_KEY is also supported.
4. For required signup verification and optional login 2FA, configure `RESEND_API_KEY` and a verified sender in `RESEND_FROM`. Restart Next.js or redeploy. Use **Profile → Enable email 2FA**. Keep delivery configured while any account requires it. The resend.dev test sender only delivers to the Resend account owner.

For Vercel, set DATABASE_URL (or POSTGRES_URL or SUPABASE_DB_URL), SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, SUPABASE_SECRET_KEY, RESEND_API_KEY and RESEND_FROM in the project's Production environment and create a new production deployment. Never commit .env.local. Open /api/account in a signed-out browser to check missing names, configured, signupEnabled, resend and testSender. These flags indicate variable presence only. They do not test database credentials or deliver mail.
5. Signup sends a branded Resend code before creating the user. Keep the signup window open. The server stores only hashes of the browser ticket and code, and consumes the challenge before creating an email-confirmed user. On login the server checks the password with Supabase. Supabase tokens stay server-side. Private data requires a separate opaque, HTTP-only app cookie with a 14-day lifetime. When enabled, the app verifies an email code before creating this session. Codes expire in ten minutes with five attempts and a one-minute send cooldown. Changing the setting requires a code and revokes existing sessions. Use HTTPS outside localhost.

Guest settings fill missing account settings on login. The server reads board_theme, piece_set and sound_pack from twin.profiles.preferences and accepts legacy theme, pieces and pack. Only a trusted database administrator can set the premium JSON boolean. The upgrade preview has no checkout.

## Game verification and reports

Set GAME_SOURCE_SECRET to a stable random server-only secret shared by all deployments. The app otherwise uses an available Supabase server credential or an ephemeral key in guest-only development. Rotating the signing key invalidates existing proofs. Import the original link again to restore verification.

The server signs the canonical URL, game ID, provider identities, ratings and SHA-256 of the PGN. Only games with matching provider identities, game-time ratings, move evidence and a valid current proof count in verified history. Reimport older links to refresh their proof. Verified overall and phase estimates use 75% game-time Elo and 25% of the accuracy estimate, capped at 300 points from each player’s anchor. Unverified ratings use accuracy alone. Older imports, pasted PGNs, studies and games missing trusted identities remain unverified. Report percentages are based on matched engine evaluations. Estimated ratings are heuristic, separate from provider ratings.

## Practice

Guests get five replayable starter puzzles. A free account can start five distinct puzzles per UTC day. Opening the catalog and replaying a puzzle already opened today are free. Premium accounts have unlimited starts. The signed-in catalog uses the curated Lichess pack. When the table is empty it falls back to the bundled puzzles. Run `npm run validate:puzzles` for the bundled lines.

### Lichess puzzle pack

[The official Lichess database](https://database.lichess.org/#puzzles) is CC0. Use Node 24 with the server-only Supabase environment variables described above. Run the migration before importing.

```sh
npm run test:import
npm run import:puzzles -- lichess_db_puzzle.csv.zst --dry-run
npm run import:puzzles -- lichess_db_puzzle.csv.zst
# Or stream the latest official dump directly
npm run import:puzzles -- latest
```

The script streams Zstandard frames and validates legal UCI lines. It takes up to 5,000 unique IDs per band (below 1000, 1000-1299, 1300-1599, 1600-1899, 1900+), requiring 500 plays and popularity of 70 or more. Set PUZZLE_LIMIT to change the per-run cap up to 50,000. Batches of 250 upsert by ID without deleting older rows. A later dump can add IDs. The public.puzzles table grants read-only client access. The app's daily allowance governs training and progress, while the underlying dataset is public.

GET /api/puzzles accepts theme, minRating, maxRating and offset. Pages contain 40 summaries nearest to the primary tracked player's most recently imported verified game rating, falling back to 1200. POST a selected id to open it. The first UCI move belongs to the opponent and is applied before training begins.

### Miss Puzzles

The retry queue is private and independent from puzzle starts. Free users have five fixed slots per UTC date. Both /api/library and /api/miss-puzzles serialize claims on the authenticated profile. Duplicates and solves never free a slot. Overflow reviews save no extra miss rows. At 00:00 UTC or the next visit, the browser checks the most recently viewed mainlines against the existing engine cache, newest moves first. The server fills only available slots for its own UTC date. Without cached reviews the new day starts empty until review runs again. Guests use device-local IndexedDB. Premium retains the latest 25 positions. /premium is a preview only.

## Library and public profiles

Guest IDs live in localStorage. Guest history and progress live in IndexedDB. The old `2win:v1` library imports on first use. After signing in, use **Profile → Move guest history and progress** to merge once, clear the guest library and rotate its ID. Import only your own data on a shared device. The demo games and example miss are synthetic. The puzzle and lesson catalogs are shared. Puzzle ratings are curated estimates. Revealing a solution does not count as solving it. The opening explorer groups reviewed games by detected ECO and name and links to each source game.

Track Chess.com and Lichess usernames in Profile, with one primary per platform. In History or Review, select **Recent games** to preview and import one game. Lichess returns up to 20 recent games. For Chess.com, the latest archive is used by default. Choose a month or leave it blank for the latest available archive. **Sync & review** saves completed standard chess games and opens the newest. Sync is manual and deduplicates by game ID. Other accounts can track the same handle. Untracking keeps previously imported games.

**Import PGN** also accepts a tracked username, a Chess.com live or daily link, or a public Lichess game, study or chapter link. Study links use the first playable chapter. The server uses the [Lichess export API](https://lichess.org/api) and validates hosts and IDs before making requests. The total fetch timeout is 15 seconds. Links refresh the canonical game on the server. Unseen Chess.com links rely on public game metadata from an undocumented Chess.com callback to locate the month, then fetch the [public player archive](https://support.chess.com/en/articles/9650547-published-data-api). If the monthly PGN is pending, the server can replay a finished game's public move list and check its ID, moves, player records and ratings. Missing or conflicting evidence keeps the game unverified. Reimport the link to refresh saved metadata, including public Chess.com country flags and flair displayed beside verified names. Flag SVGs are served locally from the flag-icons package. When metadata is restricted or unavailable, paste PGN or sync the relevant month. 2WinChess is independent of Chess.com.

## Customization and demos

Open the account menu and choose **Customize** for a live preview of Classic, Facet or Arc pieces, six board themes and four Web Audio sound packs. Preview each cue and mute individual packs or all sounds. Inline SVG presets and generated audio buffers are reused. Guests save settings on this browser. Signed-in profiles sync preferences through the account API. The navbar speaker also toggles sound.

The dashboard waits for the current library to load. Use **Try a demo** or open [demo review](http://localhost:3000/review?demo=1) to explore the sample games. Regular history and stats exclude demo fixtures.

## Review

Stockfish 19 lite analyzes the selected ply, neighbors, then remaining positions locally with three variations. The [engine entitlement](src/lib/engine-tier.ts) defaults to depth 18 and allows depths 18–20. The Premium dialog previews locked depths 21–22, cloud analysis and a planned engine placeholder. There is no active premium service or checkout. Scores use White’s perspective. Each owner has a 1,024-position LRU cache keyed by FEN (excluding fullmove number) and target depth. IndexedDB stores evaluations. Move ratings are memoized per outgoing move and recomputed on reload. Pruning scratch variations after the 15-branch threshold leaves analysis intact. Branches last until you leave the game. Missing assets show unranked legal moves.

Best move arrows use the top engine line. Attack arrows show legal captures. Fork arrows require two viable non-pawn targets after checking legal exchanges and available Stockfish lines. A direct check counts as one forcing threat. When there is no current fork, the board can preview one fork setup. Best-move and mate arrows take priority at shared destinations. Checkmate threat arrows show immediate mates and, when passing would be legal, mates the opponent could play if given a free turn.

The [rating heuristics](src/lib/ratings.ts) use 9 Stunning, 8 Critical, 7 Best, 6 Excellent, 5 Solid, 4 Opening, 3 Inaccuracy, 2b Miss, 2 Mistake and 1 Awful. Stunning! uses the diamond in Review and the Report. Candidates keep their ordinary rating until a separate depth-20 Stockfish pass verifies both positions within 12 seconds per move. Completed checks are cached per owner by normalized FEN, played move and verification depth. Interrupted checks can retry on a later visit. The move must rank in Stockfish's top five, with less than 55 cp lost both in the ranked comparison and against best defence. Misses, inaccuracies, mistakes, blunders, slower mates and forced moves are excluded. If the best defence declines an offered piece, a separate depth-20 search tests the strongest qualifying capture of that piece. Taking must be worse for the opponent and show a concrete payoff. This line never replaces the displayed defence. An ignored threat or a draw rescue requires evidence from the unrestricted best reply. The optional stunningReason identifies a forcing net gain (1), a mating sacrifice (2), a draw rescue (3), or a promotion yielding at least three points of net material (4). A material gain can qualify while still losing. If Stockfish already sees mate, its best reply must take the offered piece and the continuation must reach checkmate without slowing it down. A draw rescue requires a prior deficit of at least 200 cp or a forced loss, including when the best move draws and the second-best move loses by that margin. Draw evidence includes stalemate, repetition, terminal draws and the wrong-bishop rook-pawn fortress. A single legal move remains Forced. Delaying mate by one move earns Inaccuracy, longer delays earn Mistake. Losing a forced mate triggers a Miss. An engine-best move cannot earn Awful. For other moves, Awful requires losing at least 22 percentage points of estimated win probability using a logistic curve with a 250 cp scale. A forced mate counts as 100% for the winning side. Other missed wins require at least +1.80 for the mover, a loss of at least 1.50 and a resulting advantage below 0.60. The remaining loss thresholds are 0.20, 0.55 and 1.20, with losses below three probability points treated as Excellent. Ratings use the same reached depth on both sides of each move, except exact terminal scores. The review waits for a matching pass when depths differ. Mainline Miss, Mistake and Awful ratings become retry puzzles when the engine supplies a legal alternative. The review move bar follows the selected ply. **Show Best Moves** previews up to three candidate lines from the position before a non-best move. Choose a line to step through or replay. Hiding it returns to the original game without creating a variation. Hype FX adds a green twinkle for Best and three muted-blue sparks with a soft chime for Critical. Only Stunning dims the board, with a lightning-blue slash, slight zoom and bass hit. Disable Hype FX in review to skip these effects. Every rated move shows its icon on the destination square. Click Replay FX or the active move to replay a spotlight. Review spotlights follow Hype FX even when device reduced motion is enabled. Optional public/sounds/stunningRiser.mp3 and stunningBass.mp3 files are detected at build time. A missing bass clip uses the built-in bass hit. The riser is optional. Labels are estimates and may change with the engine or depth.

Opening positions come from the [Lichess chess-openings CC0 tables](https://github.com/lichess-org/chess-openings). Run `node scripts/openings.mjs` to rebuild the ECO index from the five bundled TSVs.

## Checks

After building, run `npm test` for Chrome tests and `npm run test:accounts` for an isolated local PostgreSQL integration run on ports 3433–3435. The latter exercises the actual SQL migration, sessions, guest migration, OTP gating, account isolation, tracking and sync with simulated external services. It uses no real accounts or emails.


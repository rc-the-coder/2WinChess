"use client";
import Link from "next/link";
import { PlayerName } from "./player-name";
import { usePathname, useRouter } from "next/navigation";
import { useMemo, useState, useEffect, useRef } from "react";
import { Chess, DEFAULT_POSITION } from "chess.js";
import { Board } from "./board";
import { Review } from "./review-panel";
import { BrandLogo, Lockup } from "../components/BrandLogo";
import { PreferencesProvider, Mute } from "../components/Preferences";
import { demoLibrary } from "../lib/library";
import { AccountPanel } from "./account-panel";
import { message } from "../lib/account";
import { useLibrary } from "./use-library";
import {
  LayoutDashboard,
  ScanSearch,
  Target,
  Puzzle,
  ChartNoAxesColumn,
  BookOpen,
  ArrowUpRight,
  ArrowRight,
  Upload,
  ChevronRight,
  History,
  X,
} from "lucide-react";
import { RecentGames } from "./recent-games";
import { Practice, Lessons } from "./training";
const tabs = [
  ["/", "Dashboard", LayoutDashboard, ""],
  ["/review", "Game Review", ScanSearch, ""],
  ["/miss-puzzles", "Miss Puzzles", Target, "Replay your missed chances."],
  ["/puzzles", "Puzzles", Puzzle, "Sharpen your tactical vision."],
  [
    "/history",
    "Game History",
    ChartNoAxesColumn,
    "Track your games and stats.",
  ],
  ["/openings", "Openings", BookOpen, "Learn opening moves by heart."],
] as const;
export default function Workspace() {
  const path = usePathname(),
    router = useRouter();
  const {
    lib,
    setIdentity,
    importRecords,
    identity,
    owner,
    warning,
    addMiss,
    solve,
    importGame,
  } = useLibrary();
  const [err, error] = useState(""),
    [id, choose] = useState(""),
    [busy, wait] = useState(false);
  const input = useRef<HTMLTextAreaElement>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const [showClocks, toggleClocks] = useState(false);
  const [demo, setDemo] = useState(false);
  const [demoSolved, setDemoSolved] = useState<string[]>([]);
  const demoKey = "2win:demo:" + owner;
  useEffect(() => {
    if (!owner || !demo) return;
    try {
      setDemoSolved(JSON.parse(sessionStorage.getItem(demoKey) ?? "[]"));
    } catch {
      setDemoSolved([]);
    }
  }, [demo, owner, demoKey]);
  async function solveDemo(id: string) {
    const next = [...new Set([...demoSolved, id])];
    setDemoSolved(next);
    try {
      sessionStorage.setItem(demoKey, JSON.stringify(next));
    } catch {
      /* demo remains usable in memory */
    }
  }
  useEffect(() => {
    const params = new URLSearchParams(location.search);
    choose(params.get("game") || "");
    setDemo(params.get("demo") === "1");
  }, []);
  async function openGame(value: string, month?: string) {
    showGame(await importGame(value, month));
  }
  function showGame(target: string) {
    setDemo(false);
    choose(target);
    dialog.current?.close();
    router.push("/review?game=" + target);
  }
  const games = demo ? demoLibrary.games : lib.games,
    game = games.find((g) => g.id === id) || games[0];
  const savedMisses = useMemo(
    () =>
      path === "/miss-puzzles"
        ? lib.misses
            .filter((p) => {
              try {
                return new Chess(p.fen).moves().length > 1;
              } catch {
                return false;
              }
            })
            .slice(0, identity.profile?.premium ? 25 : 5)
        : [],
    [path, lib.misses, identity.profile?.premium],
  );
  const locked = !demo && !identity.profile?.premium && lib.misses.length >= 5;
  const overflow =
    path === "/miss-puzzles" &&
    locked &&
    !!id &&
    !lib.misses.some((m) => m.id === id);
  useEffect(() => {
    if (overflow) router.replace("/premium");
  }, [overflow, router]);
  const verified = games.filter((g) => g.source?.verified);
  const home = path === "/",
    history = path === "/history";
  return (
    <PreferencesProvider identity={identity} owner={owner}>
      <header>
        <nav>
          <Link className="logo" href="/">
            <Lockup />
          </Link>
          <div className="tabs">
            {tabs.map(([url, name, Icon]) => (
              <Link
                key={url}
                href={url}
                aria-current={path === url ? "page" : undefined}
              >
                <Icon size={17} />
                {name}
              </Link>
            ))}
          </div>
          <div className="tools">
            <Mute />
            <AccountPanel
              onChange={setIdentity}
              identity={identity}
              openGame={openGame}
            />
          </div>
        </nav>
      </header>
      <main>
        <div className="row heading">
          <h1>
            {path === "/premium"
              ? "Premium Coming Soon"
              : history
                ? "Game History & Stats"
                : path === "/openings"
                  ? "Opening Lessons"
                  : tabs.find((t) => t[0] === path)?.[1]}
          </h1>
          {path === "/review" && game && (
            <button
              role="switch"
              aria-checked={showClocks}
              className="liveToggle"
              onClick={() => toggleClocks((v) => !v)}
            >
              <span aria-hidden="true" />
              Timestamps
            </button>
          )}
          {(history || path === "/review") &&
          identity.profile?.tracked.length ? (
            <RecentGames
              key={JSON.stringify(identity.profile.tracked)}
              profile={identity.profile}
              games={lib.games}
              choose={async (game) => showGame(await importRecords([game]))}
            />
          ) : null}
          {(home || history || path === "/review") && (
            <button
              className="dark"
              onClick={() => {
                error("");
                dialog.current?.showModal();
              }}
            >
              <Upload size={17} />
              Import PGN
            </button>
          )}
          {demo && owner && (
            <button
              className="exitDemo"
              onClick={() => {
                setDemo(false);
                choose("");
                window.history.replaceState(null, "", path);
              }}
            >
              Exit demo
            </button>
          )}
        </div>
        {warning && <p>{warning}</p>}
        {!owner &&
          !warning &&
          ["/review", "/puzzles", "/miss-puzzles", "/openings"].includes(
            path,
          ) && <p role="status">Loading library…</p>}
        {path === "/premium" && (
          <article className="empty">
            <small>2WinChess Premium &middot; Plan preview</small>
            <h2>Practice your latest 25 misses</h2>
            <p>
              Free tracking pauses after five positions and refreshes at 00:00
              UTC. You can keep replaying today's saved positions.
            </p>
            <p>
              Premium will include a larger retry queue and unlimited daily
              puzzles.
            </p>
            <Link className="primary" href="/miss-puzzles">
              Back to Miss Puzzles
            </Link>
          </article>
        )}
        {home && (
          <>
            {!owner ? (
              <section
                className="hero skeleton"
                role="status"
                aria-label="Loading recent game"
              >
                <div />
                <div />
                <div />
              </section>
            ) : !game ? (
              <section className="hero welcome">
                <div className="copy">
                  <BrandLogo height={68} />
                  <small>TwinChess</small>
                  <h2>Review your first game</h2>
                  <p>
                    Paste a PGN, Lichess link or Chess.com game link to get
                    started.
                  </p>
                  <button
                    className="primary"
                    onClick={() => dialog.current?.showModal()}
                  >
                    Import game <Upload size={17} />
                  </button>
                  <Link className="demoLink" href="/review?demo=1">
                    Try a demo <ArrowRight size={16} />
                  </Link>
                </div>
                <Board preview fen={DEFAULT_POSITION} />
              </section>
            ) : (
              <section className="hero">
                <div className="copy">
                  <small>
                    <BrandLogo height={64} /> TwinChess ·{" "}
                    {demo ? "DEMO GAME" : "LATEST GAME"}
                  </small>
                  <h2>
                    <PlayerName game={game} side="white" /> <em>vs</em>{" "}
                    <PlayerName game={game} side="black" />
                  </h2>
                  <p>
                    {game.opening} <b>·</b> {Math.ceil(game.moves.length / 2)}{" "}
                    moves <b>·</b> {game.result} &middot;{" "}
                    {game.source?.verified ? "Verified" : "Unverified PGN"}
                  </p>
                  <Link
                    className="primary"
                    href={"/review?game=" + game.id + (demo ? "&demo=1" : "")}
                  >
                    Review game <ArrowRight size={19} />
                  </Link>
                </div>
                <Board
                  preview
                  fen={game.moves[Math.min(5, game.moves.length - 1)].after}
                />
              </section>
            )}
            <h2>Quick start</h2>
            <div className="cards">
              {tabs.slice(2).map(([url, name, Icon, desc], i) => (
                <Link key={url} href={url}>
                  <i>
                    <Icon size={24} />
                  </i>
                  <ArrowUpRight size={19} />
                  <h3>{name}</h3>
                  <p>{desc}</p>
                </Link>
              ))}
            </div>
          </>
        )}
        {history && owner && (
          <div className="cards">
            {["Verified games", "White wins", "Black wins", "Draws"].map(
              (s, i) => (
                <article key={s}>
                  {s}
                  <h2>
                    {i
                      ? verified.filter(
                          (g) => g.result === ["", "1-0", "0-1", "1/2-1/2"][i],
                        ).length
                      : verified.length}
                  </h2>
                </article>
              ),
            )}
          </div>
        )}
        {(history || home) && owner && (
          <>
            <div className="row">
              <h2>{home ? "Recent games" : "All games"}</h2>
              {home && (
                <Link href="/history">
                  View all <ArrowRight size={16} />
                </Link>
              )}
            </div>
            <section className="list">
              {!games.length && (
                <p className="empty">Your imported games will appear here.</p>
              )}
              {games.slice(0, home ? 3 : undefined).map((g) => (
                <Link
                  key={g.id}
                  href={"/review?game=" + g.id + (demo ? "&demo=1" : "")}
                >
                  <History size={19} />
                  <strong>
                    <PlayerName game={g} side="white" /> <em>vs</em>{" "}
                    <PlayerName game={g} side="black" />
                  </strong>
                  <span>
                    {g.source?.verified ? "Verified" : "Unverified PGN"}{" "}
                    &middot; {g.opening}
                  </span>
                  <span>{Math.ceil(g.moves.length / 2)} moves</span>
                  <code>{g.result}</code>
                  <ChevronRight size={18} />
                </Link>
              ))}
            </section>
          </>
        )}
        {path === "/review" && owner && !game && (
          <article className="empty">
            <h2>Ready to review?</h2>
            <p>Import a PGN or game link, or explore an example.</p>
            <button
              className="primary"
              onClick={() => {
                setDemo(true);
                window.history.replaceState(null, "", "?demo=1");
              }}
            >
              Try a demo <ArrowRight size={16} />
            </button>
          </article>
        )}
        {path === "/review" && owner && game && (
          <Review
            showClocks={showClocks}
            demo={demo}
            owner={owner}
            addMiss={addMiss}
            locked={locked}
            activeMisses={lib.misses}
            key={owner + game.id}
            game={game}
            games={games}
            choose={choose}
          />
        )}
        {owner && path === "/miss-puzzles" && !demo && !savedMisses.length ? (
          <article className="empty">
            <h2>No misses yet</h2>
            <Link
              className="primary"
              style={{ display: "inline-flex" }}
              href="/review"
            >
              Review a game <ArrowRight size={16} />
            </Link>
            <p>
              {identity.profile
                ? "No saved positions have synced yet."
                : "Sign in to sync your reviews, or practice locally as a guest."}{" "}
              Review a game to save misses, mistakes and blunders. Free tracking
              refreshes at 00:00 UTC.
            </p>
            <button
              className="primary"
              onClick={() => {
                setDemo(true);
                window.history.replaceState(null, "", "?demo=1");
              }}
            >
              Try a demo
            </button>
          </article>
        ) : (
          owner &&
          !overflow &&
          (path === "/puzzles" || path === "/miss-puzzles") && (
            <Practice
              key={owner + demo + path}
              demo={demo}
              premium={identity.profile?.premium === true}
              personal={path === "/miss-puzzles"}
              items={
                path === "/puzzles"
                  ? []
                  : demo
                    ? demoLibrary.misses
                    : savedMisses
              }
              solve={demo ? solveDemo : solve}
              solved={demo ? demoSolved : lib.solved}
            />
          )
        )}
        {path === "/openings" && owner && (
          <Lessons key={owner + demo} games={games} demo={demo} />
        )}
      </main>
      <footer>
        <Link className="logo" href="/">
          <Lockup />
        </Link>
        <span>TwinChess</span>
      </footer>
      <dialog ref={dialog}>
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            try {
              wait(true);
              await openGame(
                String(new FormData(e.currentTarget).get("pgn")).trim(),
              );
            } catch (e) {
              error(message(e));
            } finally {
              wait(false);
            }
          }}
        >
          <div className="row">
            <h2>Import game</h2>
            <button
              type="button"
              aria-label="Close"
              onClick={() => dialog.current?.close()}
            >
              <X />
            </button>
          </div>
          <textarea
            required
            ref={input}
            name="pgn"
            onChange={() => {
              if (err) error("");
            }}
            aria-label="PGN"
            placeholder="Paste PGN, Lichess game or study URL, Chess.com game link or tracked username"
          />
          {err ? (
            <>
              <p role="alert">{err}</p>
              <button
                type="button"
                onClick={() => {
                  error("");
                  if (input.current) {
                    input.current.value = "";
                    input.current.focus();
                  }
                }}
              >
                Paste PGN instead
              </button>
            </>
          ) : (
            <p>
              Use a PGN, public Lichess game or study, Chess.com live or daily
              link, or tracked handle. Study links open the first playable
              chapter. Independent of both sites.
            </p>
          )}
          <button disabled={busy || !owner} className="dark">
            {busy ? "Loading…" : "Import & review"}
          </button>
        </form>
      </dialog>
    </PreferencesProvider>
  );
}

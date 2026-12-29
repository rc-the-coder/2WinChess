"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useState, useEffect, useRef } from "react";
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
import { puzzles, lessons } from "../lib/data";
import type { PuzzleItem } from "../types/chess";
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
  const { lib, identity, owner, warning, addMiss, solve, importGame } =
    useLibrary();
  const [err, error] = useState(""),
    [id, choose] = useState(""),
    [busy, wait] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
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
    const target = await importGame(value, month);
    setDemo(false);
    choose(target);
    dialog.current?.close();
    router.push("/review?game=" + target);
  }
  const games = demo ? demoLibrary.games : lib.games,
    game = games.find((g) => g.id === id) || games[0];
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
            <AccountPanel identity={identity} openGame={openGame} />
          </div>
        </nav>
      </header>
      <main>
        <div className="row heading">
          <h1>
            {history
              ? "Game History & Stats"
              : path === "/openings"
                ? "Opening Lessons"
                : tabs.find((t) => t[0] === path)?.[1]}
          </h1>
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
          ["/review", "/puzzles", "/miss-puzzles"].includes(path) && (
            <p role="status">Loading library…</p>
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
                  <p>Paste a PGN or Chess.com game link to get started.</p>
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
                    {game.white} <em>vs</em> {game.black}
                  </h2>
                  <p>
                    {game.opening} <b>·</b> {Math.ceil(game.moves.length / 2)}{" "}
                    moves <b>·</b> {game.result}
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
            {["Games", "White wins", "Black wins", "Draws"].map((s, i) => (
              <article key={s}>
                {s}
                <h2>
                  {i
                    ? games.filter(
                        (g) => g.result === ["", "1-0", "0-1", "1/2-1/2"][i],
                      ).length
                    : games.length}
                </h2>
              </article>
            ))}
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
                    {g.white} <em>vs</em> {g.black}
                  </strong>
                  <span>{g.opening}</span>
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
            demo={demo}
            owner={owner}
            addMiss={addMiss}
            key={owner + game.id}
            game={game}
            games={games}
            choose={choose}
          />
        )}
        {owner && path === "/miss-puzzles" && !demo && !lib.misses.length ? (
          <article className="empty">
            <h2>No misses yet</h2>
            <p>Review a game to turn missed wins into puzzles.</p>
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
          (path === "/puzzles" || path === "/miss-puzzles") && (
            <Practice
              key={demo ? "demo" : "personal"}
              items={
                path === "/puzzles"
                  ? puzzles
                  : demo
                    ? demoLibrary.misses
                    : lib.misses
              }
              solve={demo ? solveDemo : solve}
              solved={demo ? demoSolved : lib.solved}
            />
          )
        )}
        {path === "/openings" && <Lessons />}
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
            name="pgn"
            aria-label="PGN"
            placeholder="Paste a PGN, Chess.com game link or tracked username…"
          />
          <p>
            {err ||
              "Independent of Chess.com. Use public game links, tracked handles or PGN."}
          </p>
          <button disabled={busy || !owner} className="dark">
            {busy ? "Loading…" : "Import & review"}
          </button>
        </form>
      </dialog>
    </PreferencesProvider>
  );
}
function Practice({
  items,
  solve,
  solved,
}: {
  items: PuzzleItem[];
  solve: (s: string) => Promise<void>;
  solved: string[];
}) {
  const [n, next] = useState(0),
    [msg, say] = useState(""),
    [done, finish] = useState(false);
  useEffect(() => {
    const target = new URLSearchParams(location.search).get("game");
    const index = items.findIndex((item) => item.id === target);
    if (index >= 0) next(index);
  }, [items]);
  const item = items[n] ?? items[0],
    c = new Chess(item.fen);
  if (done) c.move(item.solution);
  return (
    <section className="split">
      <Board
        flipped={item.fen.includes(" b ")}
        fen={c.fen()}
        play={
          done
            ? undefined
            : async (m) => {
                if (m === item.solution) {
                  finish(true);
                  await solve(item.id);
                  say("Correct! " + m);
                } else say("Try another move.");
              }
        }
      />
      <article>
        <small>
          {solved.filter((s) => items.some((t) => t.id === s)).length} /{" "}
          {items.length} SOLVED
        </small>
        <h2>{item.title}</h2>
        <p>
          {msg ||
            (c.turn() === "w" ? "White" : "Black") +
              " to move. Click or drag a piece."}
        </p>
        {!done && <button onClick={() => say(item.hint)}>Hint</button>}
        <button
          className="dark"
          onClick={() => {
            next((n + 1) % items.length);
            finish(false);
            say("");
          }}
        >
          {items.length === 1 ? "Retry" : "Next puzzle"}
        </button>
      </article>
    </section>
  );
}
function Lessons() {
  const [n, pick] = useState(0),
    [step, set] = useState(0),
    [msg, say] = useState("");
  const { tips, line } = lessons[n],
    c = new Chess();
  line.slice(0, step).forEach((m) => c.move(m));
  return (
    <section className="split">
      <Board
        fen={c.fen()}
        play={
          step === line.length
            ? undefined
            : (m) => {
                if (m !== line[step])
                  return say("Try " + line[step] + " instead.");
                say("");
                set(Math.min(step + 2, line.length));
              }
        }
      />
      <article>
        <select
          aria-label="Lesson"
          value={n}
          onChange={(e) => {
            pick(+e.target.value);
            set(0);
            say("");
          }}
        >
          {lessons.map((l, i) => (
            <option key={i} value={i}>
              {l.title}
            </option>
          ))}
        </select>
        <p>{line.slice(0, step).join(" ")}</p>
        <h2>{line[step] ? "Play " + line[step] : "Lesson complete"}</h2>
        <p>{msg || tips[step]}</p>
        <h3>Pawn structure & plan</h3>
        <p>{lessons[n].plan}</p>
        <h3>Common mistake</h3>
        <p>{lessons[n].mistake}</p>
        <button
          onClick={() => {
            set(0);
            say("");
          }}
        >
          Restart
        </button>
      </article>
    </section>
  );
}

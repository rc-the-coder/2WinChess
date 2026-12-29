"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useState, useEffect, useRef } from "react";
import { Chess, type Square } from "chess.js";
import { Chessboard } from "react-chessboard";
import {
  ChessKnight,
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
  ChevronLeft,
  X,
  History,
  ChevronsLeft,
  ChevronsRight,
} from "lucide-react";
import {
  initial,
  repository,
  parseGame,
  misses,
  puzzles,
  lessons,
  type Library,
} from "../lib/data";
import type { GameRecord, PuzzleItem } from "../types/chess";
import { Stockfish } from "../lib/stockfish";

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
function Board({
  fen,
  play,
  preview = false,
}: {
  fen: string;
  play?: (san: string) => void;
  preview?: boolean;
}) {
  const [from, set] = useState("");
  const game = new Chess(fen);
  function move(source: string, target: string) {
    set("");
    try {
      const m = game.move({ from: source, to: target, promotion: "q" });
      play?.(m.san);
      return false;
    } catch {
      return false;
    }
  }
  const styles: Record<string, React.CSSProperties> = {};
  if (from) {
    styles[from] = { background: "#ffc36a" };
    for (const m of game.moves({ square: from as Square, verbose: true }))
      styles[m.to] = {
        backgroundImage: "radial-gradient(#172a2680 20%,transparent 22%)",
      };
  }
  if (preview) styles.h5 = { background: "#ffac65" };
  return (
    <div className={preview ? "preview" : "board"}>
      <Chessboard
        options={{
          position: fen,
          showNotation: !preview,
          allowDragging: !!play,
          allowDrawingArrows: !preview,
          showAnimations: false,
          squareStyles: styles,
          lightSquareStyle: { backgroundColor: "#f7edd6" },
          darkSquareStyle: { backgroundColor: "#82a794" },
          onPieceDrop: ({ sourceSquare, targetSquare }) =>
            targetSquare ? move(sourceSquare, targetSquare) : false,
          onSquareClick: ({ square }) => {
            if (!play) return;
            if (from === square) set("");
            else if (game.get(square as Square)?.color === game.turn())
              set(square);
            else if (from) move(from, square);
          },
        }}
      />
    </div>
  );
}
export default function Workspace() {
  const path = usePathname(),
    router = useRouter();
  const [lib, update] = useState(initial),
    [warning, warn] = useState(""),
    [err, error] = useState(""),
    [id, choose] = useState("");
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    repository
      .load()
      .then(update)
      .catch(() =>
        warn("Storage unavailable. Changes may only last this session."),
      );
    choose(new URLSearchParams(location.search).get("game") || "");
  }, []);
  async function save(data: Library) {
    update(data);
    try {
      await repository.save(data);
    } catch {
      warn("Could not save to this browser.");
    }
  }
  const games = lib.games,
    game = games.find((g) => g.id === id) || games[0];
  const home = path === "/",
    history = path === "/history";
  const solve = (key: string) => {
    if (!lib.solved.includes(key))
      save({ ...lib, solved: [...lib.solved, key] });
  };
  return (
    <>
      <header>
        <nav>
          <Link className="logo" href="/">
            <i>
              <ChessKnight size={27} />
            </i>
            2WinChess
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
        </div>
        {warning && <p>{warning}</p>}
        {home && (
          <>
            <section className="hero">
              <div className="copy">
                <small>
                  <span /> LATEST GAME
                </small>
                <h2>
                  {game.white} <em>vs</em> {game.black}
                </h2>
                <p>
                  {game.opening} <b>·</b> {Math.ceil(game.moves.length / 2)}{" "}
                  moves <b>·</b> {game.result}
                </p>
                <Link className="primary" href={"/review?game=" + game.id}>
                  Review game <ArrowRight size={19} />
                </Link>
              </div>
              <Board
                preview
                fen={game.moves[Math.min(5, game.moves.length - 1)].after}
              />
            </section>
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
        {history && (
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
        {(history || home) && (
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
              {games.slice(0, home ? 3 : undefined).map((g) => (
                <Link key={g.id} href={"/review?game=" + g.id}>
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
        {path === "/review" && (
          <Review key={game.id} game={game} games={games} choose={choose} />
        )}
        {(path === "/puzzles" || path === "/miss-puzzles") && (
          <Practice
            items={path === "/puzzles" ? puzzles : misses}
            solve={solve}
            solved={lib.solved}
          />
        )}
        {path === "/openings" && <Lessons />}
      </main>
      <dialog ref={dialog}>
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            try {
              const g = parseGame(
                String(new FormData(e.currentTarget).get("pgn")).trim(),
                crypto.randomUUID(),
              );
              await save({ ...lib, games: [g, ...games] });
              choose(g.id);
              dialog.current?.close();
              router.push("/review?game=" + g.id);
            } catch {
              error("Enter a single valid PGN with at least one move.");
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
            placeholder="Paste PGN here…"
          />
          <p>{err || "Games are saved in this browser."}</p>
          <button className="dark">Import & review</button>
        </form>
      </dialog>
    </>
  );
}
function Review({
  game,
  games,
  choose,
}: {
  game: GameRecord;
  games: GameRecord[];
  choose: (id: string) => void;
}) {
  const [index, set] = useState(0);
  const current = game.moves[index - 1],
    fen = current?.after || game.moves[0].before;
  const [analysis, result] =
    useState<Awaited<ReturnType<Stockfish["analyze"]>>>();
  useEffect(() => {
    const engine = new Stockfish();
    result(undefined);
    const timer = setTimeout(
      () =>
        engine
          .analyze(fen)
          .then(result)
          .catch(() => {}),
      120,
    );
    return () => {
      clearTimeout(timer);
      engine.stop();
    };
  }, [fen]);
  return (
    <section className="split">
      <Board fen={fen} />
      <article>
        <select
          aria-label="Game"
          value={game.id}
          onChange={(e) => {
            choose(e.target.value);
            window.history.replaceState(null, "", "?game=" + e.target.value);
          }}
        >
          {games.map((g) => (
            <option key={g.id} value={g.id}>
              {g.white} vs {g.black} · {g.result}
            </option>
          ))}
        </select>
        <h3>{game.opening}</h3>
        <div className="moves">
          {game.moves.map((m, i) => (
            <button
              key={i}
              className={index === i + 1 ? "dark" : ""}
              onClick={() => set(i + 1)}
            >
              {m.before.split(" ")[5]}
              {m.before.includes(" w ") ? ". " : "... "}
              {m.san}
            </button>
          ))}
        </div>
        <div className="row">
          {[ChevronsLeft, ChevronLeft, ChevronRight, ChevronsRight].map(
            (Icon, i) => (
              <button
                key={i}
                aria-label={["First", "Previous", "Next", "Last"][i]}
                disabled={i < 2 ? !index : index === game.moves.length}
                onClick={() =>
                  set([0, index - 1, index + 1, game.moves.length][i])
                }
              >
                <Icon />
              </button>
            ),
          )}
        </div>
        <p>
          {current?.san || "Start"} {current?.classification}{" "}
          {current?.classification === "miss" && (
            <Link href="/miss-puzzles">Try again →</Link>
          )}
        </p>
        <h3>
          {analysis?.mock
            ? "Engine offline · legal moves"
            : "Stockfish 19 · " +
              (fen.includes(" w ") ? "White" : "Black") +
              " to move"}
        </h3>
        {!analysis
          ? "Analyzing…"
          : analysis.lines.length
            ? analysis.lines.map((l) => {
                const c = new Chess(fen);
                return (
                  <p key={l.rank}>
                    <strong>{l.score}</strong>{" "}
                    {l.pv
                      .slice(0, 5)
                      .map((m) => c.move(m).san)
                      .join(" ")}
                  </p>
                );
              })
            : "Game over"}
      </article>
    </section>
  );
}
function Practice({
  items,
  solve,
  solved,
}: {
  items: PuzzleItem[];
  solve: (s: string) => void;
  solved: string[];
}) {
  const [n, next] = useState(0),
    [msg, say] = useState(""),
    [done, finish] = useState(false);
  const item = items[n],
    c = new Chess(item.fen);
  if (done) c.move(item.solution);
  return (
    <section className="split">
      <Board
        key={c.fen()}
        fen={c.fen()}
        play={
          done
            ? undefined
            : (m) => {
                if (m === item.solution) {
                  finish(true);
                  solve(item.id);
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
        <p>{msg || "White to move. Click or drag a piece."}</p>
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
        key={c.fen()}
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

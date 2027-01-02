import { PlayerName } from "./player-name";
import { useMemo, useState, useEffect } from "react";
import { request, message } from "../lib/account";
import Link from "next/link";
import { Chess, DEFAULT_POSITION } from "chess.js";
import {
  ArrowUpRight,
  ChevronLeft,
  ChevronRight,
  RotateCcw,
  Lightbulb,
  Eye,
  CheckCircle2,
  BookOpen,
} from "lucide-react";
import { Board } from "./board";
import { lessons } from "../lib/data";
import { openingAt, detectOpening } from "../lib/openings";
import { sound } from "../lib/cues";
import { useSettings } from "../components/Preferences";
import type { GameRecord, PuzzleItem } from "../types/chess";

type Drill = PuzzleItem & {
  theme?: string;
  rating?: number;
  gameId?: string;
  ply?: number;
};
function reviewUrl(id: string, demo: boolean, ply = 0) {
  return (
    "/review?game=" +
    encodeURIComponent(id) +
    "&ply=" +
    ply +
    (demo ? "&demo=1" : "")
  );
}
type Summary = Pick<Drill, "id" | "title" | "theme" | "rating" | "ply">;
type Catalog = {
  items: Summary[];
  pack?: boolean;
  themes?: string[];
  more?: boolean;
  target?: number;
  replays?: Summary[];
  item?: Drill;
  guest: boolean;
  remaining: number | null;
  opened: string[];
};
export function Practice({
  premium,
  items,
  personal,
  demo,
  solve,
  solved,
}: {
  premium: boolean;
  items: Drill[];
  personal: boolean;
  demo: boolean;
  solve: (s: string) => Promise<void>;
  solved: string[];
}) {
  const [offset, page] = useState(0);
  const [theme, filter] = useState(""),
    [band, level] = useState(""),
    [id, pick] = useState("");
  useEffect(() => {
    pick(new URLSearchParams(location.search).get("game") ?? "");
  }, []);
  const ranges: Record<string, string> = {
    low: "maxRating=899",
    mid: "minRating=900&maxRating=1199",
    high: "minRating=1200&maxRating=1499",
    expert: "minRating=1500",
    advanced: "minRating=1500&maxRating=1799",
    master: "minRating=1800&maxRating=2099",
    top: "minRating=2100",
  };
  const query =
    "puzzles?theme=" +
    encodeURIComponent(theme) +
    "&offset=" +
    offset +
    "&" +
    (ranges[band] ?? "");
  const [fetching, loading] = useState(false);
  const [catalog, show] = useState<Catalog>(),
    [error, say] = useState(""),
    [busy, wait] = useState(false),
    [refresh, reload] = useState(0);
  useEffect(() => {
    if (personal) return;
    let live = true;
    const update = () => {
      say("");
      loading(true);
      request<Catalog>(query)
        .then((data) => {
          if (live) show(data);
        })
        .catch((e) => {
          if (live) say(message(e));
        })
        .finally(() => {
          if (live) loading(false);
        });
    };
    update();
    const now = new Date(),
      midnight = new Date(now);
    midnight.setUTCHours(24, 0, 0, 100);
    const timer = setTimeout(() => reload((v) => v + 1), +midnight - +now);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [personal, refresh, query]);
  const pool: Summary[] = personal ? items : (catalog?.items ?? []);
  const options = catalog?.pack
    ? pool
    : pool.filter(
        (p) =>
          (!theme || theme === p.theme) &&
          (!band ||
            (band === "low"
              ? p.rating! < 900
              : band === "mid"
                ? p.rating! >= 900 && p.rating! < 1200
                : band === "high"
                  ? p.rating! >= 1200 && p.rating! < 1500
                  : p.rating! >= 1500)),
      );
  function opened(data: Pick<Catalog, "item" | "opened" | "remaining">) {
    show((prev) =>
      prev
        ? {
            ...prev,
            ...data,
            replays:
              prev.pack && data.item
                ? [
                    data.item,
                    ...(prev.replays ?? []).filter(
                      (x) => x.id !== data.item?.id,
                    ),
                  ]
                : prev.replays,
          }
        : prev,
    );
  }
  const index = Math.max(
      0,
      options.findIndex((p) => p.id === id),
    ),
    selected = options[index];
  const item = personal
    ? items[index]
    : catalog?.item?.id === selected?.id
      ? catalog?.item
      : undefined;
  const auto =
    !!catalog &&
    (catalog.remaining === null || catalog.opened.includes(selected?.id));
  const target = selected?.id;
  useEffect(() => {
    if (!target || personal || item || !auto || fetching) return;
    let live = true;
    request<Catalog>("puzzles", { id: target })
      .then((data) => {
        if (live) opened(data);
      })
      .catch((e) => {
        if (live) say(message(e));
      });
    return () => {
      live = false;
    };
  }, [target, personal, item, auto, refresh, fetching]);
  const quota = personal ? (
    <small>
      {premium
        ? "Latest 25 misses"
        : items.length + " / 5 saved today - resets at 00:00 UTC"}{" "}
      {!premium && items.length >= 5 && (
        <Link href="/premium">Tracking paused - Preview Premium</Link>
      )}
    </small>
  ) : catalog?.guest ? (
    <small>Guest practice &middot; Sign in for the Lichess puzzle pack</small>
  ) : catalog?.remaining === null ? (
    <small>Premium &middot; Unlimited puzzles</small>
  ) : (
    <>
      <small>
        {catalog?.remaining} of 5 new puzzles left &middot; Resets 00:00 UTC
      </small>
      <details>
        <summary>Upgrade to Premium</summary>
        <p>
          Unlimited puzzles and your latest 25 misses. Paid upgrades are not
          available yet.
        </p>
      </details>
    </>
  );
  const filters = !personal && (
    <>
      {" "}
      {catalog?.pack && (
        <small>Lichess puzzles &middot; Closest to {catalog.target}</small>
      )}
      <div className="filters">
        <label>
          Theme
          <select
            aria-label="Theme"
            value={theme}
            onChange={(e) => {
              filter(e.target.value);
              page(0);
              pick("");
            }}
          >
            <option value="">All themes</option>
            {(catalog?.themes ?? [...new Set(pool.map((p) => p.theme))]).map(
              (t) => (
                <option key={t}>{t}</option>
              ),
            )}
          </select>
        </label>
        <label>
          Rating
          <select
            aria-label="Rating"
            value={band}
            onChange={(e) => {
              level(e.target.value);
              page(0);
              pick("");
            }}
          >
            <option value="">All ratings</option>
            <option value="low">Under 900</option>
            <option value="mid">900–1199</option>
            <option value="high">1200-1499</option>
            {catalog?.pack ? (
              <>
                <option value="advanced">1500-1799</option>
                <option value="master">1800-2099</option>
                <option value="top">2100+</option>
              </>
            ) : (
              <option value="expert">1500+</option>
            )}
          </select>
        </label>
      </div>
      {catalog?.pack && (
        <div className="row">
          {offset > 0 && (
            <button
              onClick={() => {
                page(offset - 40);
                pick("");
              }}
            >
              Previous set
            </button>
          )}
          {catalog.more && (
            <button
              onClick={() => {
                page(offset + 40);
                pick("");
              }}
            >
              More puzzles
            </button>
          )}
          {!!catalog.replays?.length && catalog.remaining !== null && (
            <select
              aria-label="Replay today's puzzles"
              value=""
              onChange={(e) => {
                const id = e.target.value;
                const item = catalog.replays?.find((x) => x.id === id);
                if (item) {
                  show({
                    ...catalog,
                    items: [item, ...catalog.items.filter((x) => x.id !== id)],
                  });
                  pick(id);
                }
              }}
            >
              <option value="">Replay today</option>
              {catalog.replays.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.title}
                </option>
              ))}
            </select>
          )}
        </div>
      )}
    </>
  );
  if (error)
    return (
      <article role="alert">
        {error}
        <button
          onClick={() => {
            say("");
            reload((v) => v + 1);
          }}
        >
          Reload puzzles
        </button>
      </article>
    );
  if (!personal && !catalog)
    return <article role="status">Loading puzzles...</article>;
  if (selected && !item)
    return (
      <article className="training puzzleChooser">
        {quota}
        {filters}
        <h2>{selected.title}</h2>
        {auto ? (
          <p role="status">Loading position...</p>
        ) : catalog?.remaining ? (
          <button
            className="dark"
            disabled={busy || fetching}
            onClick={async () => {
              wait(true);
              try {
                opened(await request<Catalog>("puzzles", { id: target }));
              } catch (e) {
                say(message(e));
              } finally {
                wait(false);
              }
            }}
          >
            {busy ? "Opening..." : "Start puzzle"}
          </button>
        ) : (
          <p>Daily limit reached. Replay an opened puzzle for free.</p>
        )}
        <div className="drillList">
          {options.map((o) => (
            <button
              key={o.id}
              disabled={busy}
              aria-pressed={target === o.id}
              onClick={() => pick(o.id)}
            >
              {o.title}
              <span>
                {catalog?.opened.includes(o.id) ? "Replay" : o.rating}
              </span>
            </button>
          ))}
        </div>
      </article>
    );
  if (!item)
    return (
      <article className="training">
        {filters}
        <h2>No puzzles match</h2>
        <button
          onClick={() => {
            filter("");
            page(0);
            level("");
          }}
        >
          Clear filters
        </button>
      </article>
    );
  return (
    <DrillBoard
      key={item.id}
      {...{ item, solve, solved, options, index, pick, demo }}
    >
      {quota}
      {filters}
    </DrillBoard>
  );
}
function DrillBoard({
  item,
  solve,
  solved,
  options,
  index,
  pick,
  demo,
  children,
}: {
  item: Drill;
  solve: (s: string) => Promise<void>;
  solved: string[];
  options: Summary[];
  index: number;
  pick: (id: string) => void;
  demo: boolean;
  children: React.ReactNode;
}) {
  const [state, set] = useState<
    "ready" | "hint" | "wrong" | "correct" | "shown"
  >("ready");
  const { prefs } = useSettings();
  const [step, advance] = useState(0);
  const line = useMemo(() => {
    try {
      const c = new Chess(item.fen);
      return [item.solution, ...(item.continuation ?? [])].map((m) =>
        c.move(m),
      );
    } catch {
      return [];
    }
  }, [item]);
  const done = state === "correct" || state === "shown",
    reply = !done && step % 2 === 1;
  const result = line[step],
    last = done ? line.at(-1) : line[step - 1];
  const answer = line.map((m) => m.san).join(" ");
  useEffect(() => {
    if (!reply) return;
    const timer = setTimeout(() => {
      sound("move", item.id + step, prefs);
      advance(step + 1);
    }, 450);
    return () => clearTimeout(timer);
  }, [reply, item.id, step, prefs]);
  const count = options.filter((p) => solved.includes(p.id)).length;
  const go = (delta: number) => {
    advance(0);
    set("ready");
    pick(options[(index + delta + options.length) % options.length].id);
  };
  const black = item.fen.includes(" b ");
  return (
    <section className="split training">
      <div className="stage">
        {result ? (
          <Board
            fen={last?.after ?? item.fen}
            flipped={black}
            lastMove={last}
            play={
              done || reply
                ? undefined
                : (san) => {
                    if (
                      san !== result.san &&
                      !(
                        item.id.startsWith("lichess:") &&
                        result.san.endsWith("#") &&
                        san.endsWith("#")
                      )
                    ) {
                      set("wrong");
                      sound("retry", "wrong" + san, prefs);
                      return;
                    }
                    if (step + 1 < line.length) {
                      set("ready");
                      advance(step + 1);
                      return;
                    }
                    set("correct");
                    sound("solved", "solved" + item.id, prefs);
                    void solve(item.id);
                  }
            }
          />
        ) : (
          <p>This position is unavailable. Choose another puzzle.</p>
        )}
        <div className="transport">
          <button
            aria-label="Previous puzzle"
            disabled={options.length === 1}
            onClick={() => go(-1)}
          >
            <ChevronLeft size={18} />
          </button>
          <button onClick={() => go(0)}>
            <RotateCcw size={15} />
            Retry
          </button>
          <button
            className="dark"
            disabled={options.length === 1}
            onClick={() => go(1)}
          >
            Next puzzle
            <ChevronRight size={16} />
          </button>
        </div>
      </div>
      <article>
        <div className="row">
          <small>
            {count} / {options.length} SOLVED
          </small>
          <span>
            {index + 1} of {options.length}
          </span>
        </div>
        <progress value={count} max={options.length} />
        {children}
        {item.rating && (
          <small>
            {item.theme} ·{" "}
            {item.id.startsWith("lichess:") ? "Lichess" : "Estimated"}{" "}
            {item.rating}
          </small>
        )}
        <h2>{item.title}</h2>
        <p role="status" className={"feedback " + state}>
          {reply
            ? "Opponent replies..."
            : state === "correct"
              ? "Correct! " + answer
              : state === "shown"
                ? "Solution · " + answer
                : state === "wrong"
                  ? "Try another move."
                  : state === "hint"
                    ? item.hint
                    : (black ? "Black" : "White") +
                      " to move. Click or drag a piece."}
        </p>
        <div className="actions">
          <button
            disabled={done || reply}
            onClick={() => {
              set("hint");
              sound("hint", "hint" + item.id, prefs);
            }}
          >
            <Lightbulb size={16} />
            Hint
          </button>
          <button
            disabled={done || reply || !result}
            onClick={() => set("shown")}
          >
            <Eye size={16} />
            Show solution
          </button>
        </div>
        {step > 0 && !done && (
          <p>
            {line
              .slice(0, step)
              .map((m) => m.san)
              .join(" ")}
          </p>
        )}
        {item.gameId && (
          <Link
            className="sourceGame"
            href={reviewUrl(item.gameId, demo, (item.ply ?? 1) - 1)}
          >
            Review position <ArrowUpRight size={16} />
          </Link>
        )}
        <h3>{item.gameId ? "Saved positions" : "Practice set"}</h3>
        <div className="drillList">
          {options.map((p, i) => (
            <button
              key={p.id}
              aria-pressed={index === i}
              onClick={() => go(i - index)}
            >
              <span>
                {i + 1}. {p.title}
              </span>
              {solved.includes(p.id) ? (
                <CheckCircle2 size={16} />
              ) : (
                <span>{p.rating ?? "Ply " + p.ply}</span>
              )}
            </button>
          ))}
        </div>
      </article>
    </section>
  );
}
function groupGames(games: GameRecord[]) {
  const groups = new Map<string, GameRecord[]>();
  for (const game of games) {
    const match = detectOpening(game.moves, game.opening);
    const label = ["eco" in match ? match.eco : game.eco, match.opening]
      .filter(Boolean)
      .join(" · ");
    if (!groups.has(label)) groups.set(label, []);
    groups.get(label)!.push(game);
  }
  return [...groups].sort((a, b) => b[1].length - a[1].length);
}
export function Lessons({
  games,
  demo,
}: {
  games: GameRecord[];
  demo: boolean;
}) {
  const groups = useMemo(() => groupGames(games), [games]);
  const [n, pick] = useState(0),
    [step, set] = useState(0),
    [msg, say] = useState(""),
    [chosen, choose] = useState("");
  const { prefs } = useSettings();
  const lesson = lessons[n];
  const group = groups.find(([label]) => label === chosen);
  const line = useMemo(() => {
    if (group) {
      const moves = group[1][0].moves;
      const end = moves.findLastIndex((m) => openingAt(m.after));
      return moves.slice(0, end < 0 ? 12 : end + 1);
    }
    const c = new Chess();
    return lesson.line.map((m) => c.move(m));
  }, [lesson, group]);
  const at = Math.min(step, line.length),
    current = line[at],
    previous = line[at - 1];
  const jump = (i: number) => {
    set(i);
    say("");
  };
  const start = () => jump(0);
  const fen = previous?.after ?? line[0]?.before ?? DEFAULT_POSITION;
  return (
    <section className="split training">
      <div className="stage">
        <Board
          fen={fen}
          lastMove={previous}
          play={
            !current
              ? undefined
              : (san) => {
                  if (san !== current.san) {
                    say("Try " + current.san + " instead.");
                    sound("retry", "lesson" + san, prefs);
                    return;
                  }
                  const next = Math.min(at + 2, line.length);
                  jump(next);
                  if (next === line.length)
                    sound("solved", "lesson" + fen, prefs);
                }
          }
        />
        <div className="transport">
          <button
            aria-label="Previous move"
            disabled={!at}
            onClick={() => jump(at - 1)}
          >
            <ChevronLeft size={18} />
          </button>
          <button onClick={start}>
            <RotateCcw size={15} />
            Restart
          </button>
          <button
            aria-label="Next move"
            disabled={!current}
            onClick={() => jump(at + 1)}
          >
            <ChevronRight size={18} />
          </button>
        </div>
        <div className="lessonLine">
          {line.map((m, i) => (
            <button
              key={i}
              className={i === at - 1 ? "dark" : ""}
              onClick={() => jump(i + 1)}
            >
              {m.san}
            </button>
          ))}
        </div>
      </div>
      <article>
        <small>
          <BookOpen size={15} /> {group ? "FROM YOUR GAMES" : "GUIDED LESSON"} ·{" "}
          {at} / {line.length}
        </small>
        <select
          aria-label="Lesson"
          value={group ? "group" : n}
          onChange={(e) => {
            pick(Number(e.target.value));
            choose("");
            start();
          }}
        >
          {group && (
            <option disabled value="group">
              {chosen}
            </option>
          )}
          {lessons.map((l, i) => (
            <option key={i} value={i}>
              {l.title}
            </option>
          ))}
        </select>
        <h2>{current ? "Play " + current.san : "Lesson complete"}</h2>
        <p role="status">
          {msg ||
            (group
              ? "Replay the opening from " +
                group[1][0].white +
                " vs " +
                group[1][0].black +
                "."
              : (lesson.tips[at] ??
                "Line complete. Restart to practice again."))}
        </p>
        {group ? (
          <>
            <h3>Matching games</h3>
            {group[1].map((g) => (
              <Link
                className="sourceGame"
                key={g.id}
                href={reviewUrl(g.id, demo)}
              >
                <PlayerName game={g} side="white" /> vs{" "}
                <PlayerName game={g} side="black" /> · {g.result}
                <ArrowUpRight size={15} />
              </Link>
            ))}
          </>
        ) : (
          <>
            <h3>Pawn structure & plan</h3>
            <p>{lesson.plan}</p>
            <h3>Common mistake</h3>
            <p>{lesson.mistake}</p>
          </>
        )}
        <h3>Your openings</h3>
        {!groups.length ? (
          <Link href="/review" className="sourceGame">
            Import a game to explore your openings <ArrowUpRight size={16} />
          </Link>
        ) : (
          <div className="drillList">
            {groups.map(([name, list]) => (
              <button
                key={name}
                aria-pressed={chosen === name}
                onClick={() => {
                  choose(name);
                  start();
                }}
              >
                {name}
                <span>{list.length}</span>
              </button>
            ))}
          </div>
        )}
      </article>
    </section>
  );
}

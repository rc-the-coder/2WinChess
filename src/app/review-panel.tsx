import { PlayerName } from "./player-name";
import { Report } from "./report";
import { useBestMoves } from "./best-moves";
import { useEffect, useMemo, useState, useLayoutEffect, useRef } from "react";
import { DEFAULT_POSITION } from "chess.js";
import Link from "next/link";
import {
  RotateCw,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
} from "lucide-react";
import type { GameRecord, MissPuzzle } from "../types/chess";
import type { DepthMode } from "../lib/analysis-cache";
import { formatEval, whitePercent } from "../lib/stockfish";
import { useAnalysis } from "../lib/use-analysis";
import {
  playedUci,
  retryRating,
  ratingName,
  labels,
  type Analysis,
} from "../lib/ratings";
import { formatPvSan } from "../lib/review";

import { Board } from "./board";
import type { Move } from "chess.js";
import { EngineControls } from "../components/EngineControls";
import { RatingBadge } from "../components/RatingBadge";
import { defaults, reviewArrows } from "../lib/arrows";
import { useSettings } from "../components/Preferences";
import { cueFor, sound } from "../lib/cues";
export function Review({
  demo,
  owner,
  addMiss,
  game,
  games,
  choose,
}: {
  demo: boolean;
  owner: string;
  addMiss: (p: MissPuzzle) => void;
  game: GameRecord;
  games: GameRecord[];
  choose: (id: string) => void;
}) {
  const [report, showReport] = useState(false);
  const [flipped, flip] = useState(false);
  const [depth, setDepth] = useState<DepthMode>("auto");
  const [modes, change] = useState(defaults);
  const { prefs } = useSettings();
  const [branches, saveBranches] = useState<
    { parent: number; at: number; moves: GameRecord["moves"] }[]
  >([]);
  const [line, selectLine] = useState(0);
  const branch = branches[line - 1];
  const moves = branch?.moves ?? game.moves;
  const fens = useMemo(
    () => [
      game.moves[0]?.before ?? DEFAULT_POSITION,
      ...moves.map((move) => move.after),
    ],
    [game.moves, moves],
  );
  const [ply, setPly] = useState(() => {
    const value = Number(
      new URLSearchParams(window.location.search).get("ply"),
    );
    return Number.isSafeInteger(value) && value >= 0 ? value : 0;
  });

  const [replay, repeat] = useState(0);
  const strip = useRef<HTMLDivElement>(null);
  const last = fens.length - 1;
  const index = Math.max(0, Math.min(ply, last));
  const fen = fens[index];
  const current = index > 0 ? moves[index - 1] : undefined;
  const lastMove = useMemo(() => {
    if (!current || (current.from && current.to)) return current;
    try {
      const uci = playedUci(current);
      return { from: uci.slice(0, 2), to: uci.slice(2, 4) };
    } catch {
      return undefined;
    }
  }, [current]);
  const {
    analysisRequestId,
    before,
    analysis,
    evaluation,
    records,
    ratings,
    target,
    pending,
  } = useAnalysis(owner, game.id + ":" + line, moves, fens, index, depth);
  useLayoutEffect(() => {
    const el = strip.current;
    if (!el) return;
    const follow = () => {
      const active = el.querySelector<HTMLElement>('[aria-current="step"]');
      el.scrollTop = active
        ? active.offsetTop - (el.clientHeight - active.offsetHeight) / 2
        : 0;
    };
    follow();
    const observer = new ResizeObserver(follow);
    observer.observe(el);
    return () => observer.disconnect();
  }, [index, line]);
  const pv = useBestMoves(
    analysisRequestId,
    current,
    before,
    ratings[index - 1],
  );
  const best = analysis?.mock ? undefined : analysis?.bestMoveUci;
  const arrows = useMemo(
    () => reviewArrows(fen, modes, best, analysis),
    [fen, modes, best, analysis],
  );
  function navigate(next: number) {
    pv.close();
    if (next === index) {
      repeat((n) => n + 1);
      return;
    }
    const move = moves[next - 1];
    if (next !== index && move)
      sound(
        cueFor(
          move.san,
          move.after,
          !branch && next === last && game.result !== "*",
        ),
        move.after,
        prefs,
      );
    setPly(next);
  }

  useEffect(() => {
    if (demo || branch || !owner) return;
    ratings.forEach((r, i) => {
      if (!r || !retryRating(r) || moves[i].classification === "miss") return;
      const record = records[i];
      const solution =
        record && formatPvSan(moves[i].before, [record.bestMoveUci]);
      if (!solution || solution === moves[i].san) return;
      addMiss({
        id: game.id + ":" + (i + 1),
        gameId: game.id,
        ply: i + 1,
        title: labels[r] + " · " + game.white + " vs " + game.black,
        fen: moves[i].before,
        solution,
        hint: "Look for a stronger alternative to " + moves[i].san + ".",
      });
    });
  }, [records, ratings, moves, branch, owner, game, addMiss, demo]);
  function play(san: string, move: Move) {
    if (move.before !== fen) return;
    if (moves[index]?.san !== san) {
      const paths = [game.moves, ...branches.map((b) => b.moves)];
      const existing = paths.findIndex(
        (path) =>
          path[index]?.san === san &&
          moves.slice(0, index).every((m, i) => path[i]?.san === m.san),
      );
      if (existing >= 0) selectLine(existing);
      else {
        const next = [...moves.slice(0, index), move];
        if (branch && index === last) {
          saveBranches(
            branches.map((b) => (b === branch ? { ...b, moves: next } : b)),
          );
        } else {
          saveBranches([...branches, { parent: line, at: index, moves: next }]);
          selectLine(branches.length + 1);
        }
      }
    }
    setPly(index + 1);
  }
  return (
    <section
      className="split review"
      data-review-motion={prefs.hypeFX !== false ? "allow" : undefined}
    >
      <div className="stage">
        <div className="position">
          <div
            className="eval"
            style={{ visibility: pv.active ? "hidden" : undefined }}
            aria-label="White evaluation"
            data-flipped={flipped}
          >
            <div style={{ height: whitePercent(evaluation) + "%" }} />
            {(evaluation.cp !== undefined ||
              evaluation.mateIn !== undefined) && (
              <span>{formatEval(evaluation.cp, evaluation.mateIn)}</span>
            )}
          </div>
          <Board
            effect={
              pv.active
                ? undefined
                : {
                    analysisRequestId,
                    plyIndex: index,

                    replay,
                    rating: ratings[index - 1],
                  }
            }
            fen={pv.fen ?? fen}
            lastMove={pv.active ? pv.last : lastMove}
            flipped={flipped}
            play={pv.active ? undefined : play}
            arrows={pv.active ? pv.arrows : arrows}
            finalFen={!branch && game.result !== "*" ? fens[last] : undefined}
          />
        </div>
        <div className="transport">
          {[ChevronsLeft, ChevronLeft, ChevronRight, ChevronsRight].map(
            (Icon, i) => (
              <button
                key={i}
                aria-label={["First", "Previous", "Next", "Last"][i]}
                disabled={i < 2 ? !index : index === last}
                onClick={() => navigate([0, index - 1, index + 1, last][i])}
              >
                <Icon />
              </button>
            ),
          )}
        </div>

        <div ref={strip} className="moves" role="group" aria-label="Game moves">
          {moves.map((m, i) => (
            <button
              key={i}
              aria-current={index === i + 1 ? "step" : undefined}
              className={index === i + 1 ? "dark" : ""}
              onClick={() => navigate(i + 1)}
            >
              {m.before.split(" ")[5]}
              {m.before.includes(" w ") ? ". " : "... "}
              {m.san}
              <RatingBadge rating={ratings[i]} />
            </button>
          ))}
        </div>
      </div>
      <article>
        <div className="gameChoice">
          {game.source?.verified &&
            (game.source.white?.country ||
              game.source.black?.country ||
              game.source.white?.flair ||
              game.source.black?.flair) && (
              <span aria-hidden="true">
                <PlayerName game={game} side="white" /> vs{" "}
                <PlayerName game={game} side="black" /> &middot; {game.result}
              </span>
            )}
          <select
            aria-label="Game"
            value={game.id}
            onChange={(e) => {
              choose(e.target.value);
              window.history.replaceState(
                null,
                "",
                "?game=" + e.target.value + (demo ? "&demo=1" : ""),
              );
            }}
          >
            {games.map((g) => (
              <option key={g.id} value={g.id}>
                {g.white} vs {g.black} · {g.result}
              </option>
            ))}
          </select>
        </div>
        <div className="panelTabs">
          <button aria-pressed={!report} onClick={() => showReport(false)}>
            Analysis
          </button>
          <button aria-pressed={report} onClick={() => showReport(true)}>
            Report
          </button>
          {!report && (
            <small className="sourceLabel">
              {branch
                ? "Variation"
                : game.source?.verified
                  ? "Verified"
                  : "Unverified PGN"}
            </small>
          )}
        </div>
        {report ? (
          branch ? (
            <p>
              Variation analysis is separate.{" "}
              <button onClick={() => selectLine(0)}>
                View mainline report
              </button>
            </p>
          ) : (
            <Report game={game} records={records} ratings={ratings} />
          )
        ) : (
          <>
            <div className="row">
              <h3>
                {game.eco && <code>{game.eco}</code>} {game.opening}
              </h3>
              <button aria-pressed={flipped} onClick={() => flip(!flipped)}>
                Flip board
              </button>
            </div>
            {!!branches.length && (
              <div className="row">
                <select
                  aria-label="Review line"
                  value={line}
                  onChange={(e) => {
                    const id = Number(e.target.value);
                    selectLine(id);
                    setPly(
                      id
                        ? branches[id - 1].at + 1
                        : (branch?.moves.findIndex(
                            (m, i) => game.moves[i]?.san !== m.san,
                          ) ?? 0),
                    );
                  }}
                >
                  <option value={0}>Mainline</option>
                  {branches.map((b, i) => (
                    <option key={i} value={i + 1}>
                      Variation {i + 1} · ply {b.at + 1} · {b.moves[b.at].san}
                    </option>
                  ))}
                </select>
                {branch && (
                  <button
                    onClick={() => {
                      selectLine(branch.parent);
                      setPly(branch.at);
                    }}
                  >
                    Return to {branch.parent ? "parent" : "mainline"}
                  </button>
                )}
              </div>
            )}

            {branches.length > 15 && (
              <div className="branchWarning" role="status">
                <span>{branches.length} scratch branches may slow review.</span>
                <button
                  onClick={() => {
                    if (
                      !window.confirm(
                        "Remove all " +
                          branches.length +
                          " scratch variations? The mainline and cached ratings will be kept.",
                      )
                    )
                      return;
                    if (branch)
                      setPly(
                        Math.max(
                          0,
                          branch.moves.findIndex(
                            (m, i) => m.san !== game.moves[i]?.san,
                          ),
                        ),
                      );
                    selectLine(0);
                    saveBranches([]);
                  }}
                >
                  Prune scratch branches
                </button>
              </div>
            )}
            <div className="row ratingReadout">
              <p>
                {current?.san || "Start"}{" "}
                {ratings[index - 1] && ratingName(ratings[index - 1]!)}{" "}
                {!branch &&
                  retryRating(ratings[index - 1]) &&
                  (!demo || current?.classification === "miss") && (
                    <Link
                      href={
                        "/miss-puzzles?game=" +
                        (current?.classification === "miss"
                          ? "miss1&demo=1"
                          : game.id + ":" + index)
                      }
                    >
                      Try again →
                    </Link>
                  )}
              </p>
              {prefs.hypeFX !== false &&
                ["7", "8", "9"].includes(ratings[index - 1] ?? "") && (
                  <button
                    className="replayFX"
                    onClick={() => repeat((n) => n + 1)}
                  >
                    <RotateCw size={14} /> Replay FX
                  </button>
                )}
            </div>
            {pv.controls}
            <EngineControls
              target={target}
              depth={depth}
              setDepth={setDepth}
              modes={modes}
              change={change}
            />
            {!pv.active && (
              <PositionAnalysis
                pending={pending}
                analysis={analysis}
                fen={fen}
              />
            )}
          </>
        )}
      </article>
    </section>
  );
}
function PositionAnalysis({
  pending,
  fen,
  analysis,
}: {
  fen: string;
  pending: boolean;
  analysis?: Analysis;
}) {
  return (
    <>
      <h3>
        {analysis?.mock
          ? "Engine offline · legal moves"
          : "Stockfish 19 · " +
            (fen.includes(" w ") ? "White" : "Black") +
            " to move"}
      </h3>
      {analysis?.limit && (
        <div className="searchLimit">
          Depth {analysis.limit.reached}/{analysis.limit.target}
          {analysis.limit.timeCapSeconds
            ? " · " + analysis.limit.timeCapSeconds + "s time cap"
            : " · stopped early"}
        </div>
      )}
      {!analysis ? (
        pending ? (
          <span className="pending">Analyzing…</span>
        ) : null
      ) : analysis.lines.length ? (
        analysis.lines.slice(0, 3).map((l) => (
          <p key={l.rank}>
            <strong>
              {analysis.mock ? "Legal move" : formatEval(l.cp, l.mateIn)}
            </strong>{" "}
            {l.san}
          </p>
        ))
      ) : (
        "Game over"
      )}
    </>
  );
}

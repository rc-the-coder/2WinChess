import { useEffect, useEffectEvent, useMemo, useRef, useState } from "react";
import { useSettings } from "../components/Preferences";
import { sound } from "../lib/cues";
import { Chess, type Move } from "chess.js";
import type { ReviewMove } from "../types/chess";
import { playedUci, type Analysis, type Rating } from "../lib/ratings";
import { formatEval } from "../lib/stockfish";
import { ArrowLeft, ArrowRight, RotateCw } from "lucide-react";

const colors = ["#22b975", "#619be6", "#b587eb"];
function linesFor(move: ReviewMove, analysis: Analysis) {
  return analysis.lines.slice(0, 3).flatMap((line) => {
    const game = new Chess(move.before),
      moves: Move[] = [];
    for (const san of line.san.split(" ")) {
      try {
        moves.push(game.move(san, { strict: true }));
      } catch {
        break;
      }
    }
    return moves.length
      ? [
          {
            moves,
            score: formatEval(line.cp, line.mateIn),
            color: colors[line.rank - 1],
          },
        ]
      : [];
  });
}
type Preview = {
  request: number;
  fen: string;
  lines: ReturnType<typeof linesFor>;
  line: number;
  step: number;
  playing: boolean;
};
export function useBestMoves(
  request: number,
  move?: ReviewMove,
  analysis?: Analysis,
  rating?: Rating,
) {
  const [state, set] = useState<Preview>();
  const active =
    state?.request === request && state?.fen === move?.before
      ? state
      : undefined;
  const candidate = useMemo(() => {
    if (
      !move ||
      !analysis?.bestMoveUci ||
      analysis.mock ||
      rating === "forced" ||
      analysis.bestMoveUci === playedUci(move)
    )
      return;
    const lines = linesFor(move, analysis);
    if (lines[0]?.moves[0].lan !== analysis.bestMoveUci) return;
    return {
      request,
      fen: move.before,
      lines,
      line: 0,
      step: 0,
      playing: false,
    };
  }, [request, move, analysis, rating]);
  const line = active?.lines[active.line],
    step = active?.step ?? 0;
  const last = line?.moves[step - 1],
    next = line?.moves[step];
  const { prefs } = useSettings();
  const previousStep = useRef(0);
  const tick = useEffectEvent((move: Move) =>
    sound("move", "preview:" + request + ":" + move.after, prefs),
  );
  useEffect(() => {
    if (last && step > previousStep.current) tick(last);
    previousStep.current = step;
  }, [step, last]);
  const arrows = useMemo(
    () =>
      active
        ? (step === 0 ? active.lines : [active.lines[active.line]]).flatMap(
            (l) => {
              const m = l.moves[step];
              return m
                ? [{ startSquare: m.from, endSquare: m.to, color: l.color }]
                : [];
            },
          )
        : [],
    [active, step],
  );
  useEffect(() => {
    if (!active?.playing || !line) return;
    const timer = setTimeout(
      () =>
        set((prev) =>
          prev === active
            ? {
                ...active,
                step: step + 1,
                playing: step + 1 < line.moves.length,
              }
            : prev,
        ),
      650,
    );
    return () => clearTimeout(timer);
  }, [active, line, step]);
  const close = () => set(undefined);
  const controls = (active || candidate) && (
    <div className="bestMoves">
      <button
        aria-pressed={!!active}
        onClick={() => (active ? close() : set(candidate))}
      >
        {active ? "Hide Best Moves" : "Show Best Moves"}
      </button>
      {active && line && (
        <>
          <p>Preview from before {move?.san}. Select a line to follow it.</p>
          {active.lines.map((l, i) => (
            <button
              className="candidate"
              key={i}
              aria-pressed={active.line === i}
              onClick={() =>
                set({ ...active, line: i, step: 0, playing: false })
              }
            >
              <span style={{ color: l.color }}>{l.score}</span>
              {l.moves.map((m, j) => (
                <span
                  key={j}
                  aria-current={
                    active.line === i && step === j + 1 ? "step" : undefined
                  }
                >
                  {m.san}
                </span>
              ))}
            </button>
          ))}
          <div className="transport">
            <button
              aria-label="Previous preview move"
              disabled={!step}
              onClick={() => set({ ...active, step: step - 1, playing: false })}
            >
              <ArrowLeft />
            </button>
            <button onClick={() => set({ ...active, step: 0, playing: true })}>
              <RotateCw />
              Replay line
            </button>
            <button
              aria-label="Next preview move"
              disabled={!next}
              onClick={() => set({ ...active, step: step + 1, playing: false })}
            >
              <ArrowRight />
            </button>
          </div>
          <small>
            Preview {step} / {line.moves.length}
          </small>
        </>
      )}
    </div>
  );
  return {
    active: !!active,
    fen: last?.after ?? active?.fen,
    last,
    arrows,
    controls,
    close,
  };
}

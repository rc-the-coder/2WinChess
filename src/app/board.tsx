import { useState, useRef, useLayoutEffect, useMemo } from "react";
import { Chess, SQUARES, type Move, type Square } from "chess.js";
import { MoveSpotlight, type MoveEffect } from "./move-spotlight";
import { useReducedMotion } from "./use-motion";
import { RatingBadge } from "../components/RatingBadge";
import { Crown } from "lucide-react";
import { Chessboard, type Arrow } from "react-chessboard";
import { facet } from "../components/pieces";
import { themes } from "../lib/preferences";
import { useSettings } from "../components/Preferences";
import { cueFor, sound } from "../lib/cues";
import { useAnnotations } from "./use-annotations";

const animationMs = 145;
function mateMarkers(game: Chess) {
  if (!game.isCheckmate()) return;
  const kings = game
    .board()
    .flat()
    .filter((p) => p?.type === "k");
  const trapped = kings.find((p) => p?.color === game.turn())?.square;
  const winner = kings.find((p) => p?.color !== game.turn())?.square;
  if (!trapped || !winner) return;
  const empty = new Set<string>(
    SQUARES.filter(
      (s) =>
        !game.get(s) &&
        Math.abs(s.charCodeAt(0) - trapped.charCodeAt(0)) <= 1 &&
        Math.abs(s.charCodeAt(1) - trapped.charCodeAt(1)) <= 1,
    ),
  );
  return { winner, empty };
}
export function Board({
  fen,
  flipped = false,
  lastMove,
  play,
  preview = false,
  arrows,
  finalFen,
  miniature = false,
  effect,
}: {
  miniature?: boolean;
  effect?: MoveEffect;
  arrows?: Arrow[];
  finalFen?: string;
  fen: string;
  lastMove?: { from?: string; to?: string };
  flipped?: boolean;
  play?: (san: string, move: Move) => void;
  preview?: boolean;
}) {
  const { prefs } = useSettings();
  const annotations = useAnnotations(fen, arrows);
  const interactive = !preview && !miniature;
  const [light, dark] = themes[prefs.theme];
  const [from, setFrom] = useState("");
  const selectedSquare = useRef("");
  const position = useRef(fen);
  const recent = useRef<{ move: Move; until: number } | null>(null);
  function select(square: string) {
    selectedSquare.current = square;
    setFrom(square);
  }
  const [promotion, setPromotion] = useState<[string, string]>();
  const root = useRef<HTMLDivElement>(null);
  const motion = !useReducedMotion();
  useLayoutEffect(() => {
    position.current = fen;
    select("");
    if (recent.current?.move.after !== fen) recent.current = null;
    setPromotion(undefined);
  }, [fen]);
  function flash(target: string, illegal: boolean) {
    const square = root.current?.querySelector(
      '[data-square="' + target + '"]',
    );
    square?.animate(
      [
        {
          boxShadow:
            "inset 0 0 0 60px " + (illegal ? "#ef444499" : "#facc1599"),
        },
        { boxShadow: "none" },
      ],
      260,
    );
    if (illegal && motion)
      root.current?.animate(
        [
          { transform: "translateX(0)" },
          { transform: "translateX(4px)" },
          { transform: "translateX(-4px)" },
          { transform: "translateX(0)" },
        ],
        160,
      );
  }
  const game = useMemo(() => new Chess(fen), [fen]);
  const mate = useMemo(() => mateMarkers(game), [game]);
  function own(square: string) {
    return game.get(square as Square)?.color === game.turn();
  }
  function repeated(square: string) {
    const last = recent.current;
    return (
      last &&
      performance.now() < last.until &&
      (last.move.from === square || last.move.to === square)
    );
  }
  function move(source: string, target: string, piece?: string) {
    if (
      !play ||
      mate ||
      fen !== position.current ||
      !own(source) ||
      source === target
    )
      return false;
    if (!piece && selectedSquare.current !== source) return false;
    const candidates = game
      .moves({ square: source as Square, verbose: true })
      .filter((m) => m.to === target);
    if (!piece && candidates.some((m) => m.promotion)) {
      select("");
      setPromotion([source, target]);
      return false;
    }
    const m = candidates.find((m) => m.promotion === piece);
    if (!m) {
      // Only a legal capture can turn an opponent's square into a destination.
      if (repeated(target) || (game.get(target as Square) && !own(target)))
        return false;
      select("");
      flash(target, true);
      sound("illegal", fen + source + target, prefs);
      return false;
    }
    select("");
    recent.current = { move: m, until: performance.now() + animationMs };
    if (m.captured) flash(target, false);
    sound(cueFor(m.san, m.after, m.after === finalFen), m.after, prefs);
    play?.(m.san, m);
    return false;
  }
  const styles: Record<string, React.CSSProperties> = {};
  if (
    lastMove?.from &&
    lastMove.to &&
    /^[a-h][1-8]$/.test(lastMove.from) &&
    /^[a-h][1-8]$/.test(lastMove.to)
  ) {
    for (const square of [lastMove.from, lastMove.to])
      styles[square] = { boxShadow: "inset 0 0 0 100px #ffc36a77" };
  }
  const targets = new Map<string, string>();
  if (from) {
    styles[from] = { background: "#facc1566" };
    for (const m of game.moves({ square: from as Square, verbose: true }))
      targets.set(m.to, m.captured ? "capture" : "quiet");
  }
  return (
    <div
      ref={root}
      {...(interactive ? annotations.handlers : {})}
      contentEditable={false}
      className={
        (preview ? "preview" : "board") + " select-none caret-transparent"
      }
    >
      <Chessboard
        options={{
          position: fen,
          id: miniature ? "settingsBoard" : "chessboard",
          pieces: prefs.pieces === "Facet" ? facet : undefined,
          arrows: annotations.arrows,
          boardOrientation: flipped ? "black" : "white",
          showNotation: !preview && !miniature,
          allowDragging: !!play && !mate && !promotion,
          canDragPiece: ({ square, piece }) =>
            !!square && own(square) && piece.pieceType[0] === game.turn(),
          allowDrawingArrows: false,
          showAnimations: motion && !preview,
          animationDurationInMs: animationMs,
          onPieceDrag: ({ square, piece }) => {
            // The drag sensor can retain its callback across animated plies.
            const live = new Chess(position.current);
            if (
              square &&
              piece?.pieceType[0] === live.turn() &&
              live.get(square as Square)?.color === live.turn()
            )
              select(square);
          },
          onPieceDragCancel: () => select(""),
          squareRenderer: ({ square, children }) => (
            <div className="squareSurface" style={styles[square]}>
              {annotations.highlights.includes(square) && (
                <span className="manualHighlight" aria-hidden="true" />
              )}
              {children}
              {lastMove?.to === square && effect?.rating && (
                <RatingBadge rating={effect.rating} />
              )}
              {mate?.empty.has(square) && (
                <span aria-hidden="true" className="mateTrap" />
              )}
              {mate?.winner === square && (
                <span
                  className="winnerCrown"
                  role="img"
                  aria-label="Winning king"
                >
                  <Crown aria-hidden="true" fill="currentColor" />
                </span>
              )}
              {targets.has(square) && (
                <span
                  key={from}
                  aria-hidden="true"
                  className={"bubble " + targets.get(square)}
                />
              )}
            </div>
          ),
          lightSquareStyle: { backgroundColor: light },
          darkSquareStyle: { backgroundColor: dark },
          lightSquareNotationStyle: { color: dark },
          darkSquareNotationStyle: { color: light },
          onPieceDrop: ({ sourceSquare, targetSquare }) => {
            if (!targetSquare || targetSquare === sourceSquare) {
              select("");
              return false;
            }
            return move(sourceSquare, targetSquare);
          },
          onSquareClick: ({ square }) => {
            annotations.clear();
            if (!play || mate || promotion || fen !== position.current) return;
            const source = selectedSquare.current;
            if (!source && repeated(square)) return;
            if (source === square) select("");
            else if (own(square)) select(square);
            else if (source) move(source, square);
          },
        }}
      />
      {effect &&
        lastMove?.from &&
        lastMove.to &&
        /^[a-h][1-8]$/.test(lastMove.from) &&
        /^[a-h][1-8]$/.test(lastMove.to) && (
          <MoveSpotlight
            key={[
              effect.analysisRequestId,
              effect.plyIndex,
              effect.replay,
            ].join(":")}
            enabled={prefs.hypeFX !== false}
            rating={effect.rating}
            from={lastMove.from}
            to={lastMove.to}
            flipped={flipped}
          />
        )}
      {promotion && (
        <div className="promote">
          {["Queen", "Rook", "Bishop", "Knight"].map((name, i) => (
            <button
              key={name}
              onClick={() => {
                setPromotion(undefined);
                move(...promotion, "qrbn"[i]);
              }}
            >
              {name}
            </button>
          ))}
          <button onClick={() => setPromotion(undefined)}>Cancel</button>
        </div>
      )}
    </div>
  );
}

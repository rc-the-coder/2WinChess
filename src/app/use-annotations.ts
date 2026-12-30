import { useLayoutEffect, useRef, useState, type MouseEvent } from "react";
import type { Arrow } from "react-chessboard";

function squareAt(event: MouseEvent) {
  return (event.target as Element).closest<HTMLElement>("[data-square]")
    ?.dataset.square;
}
function same(a: Arrow, b: Arrow) {
  return a.startSquare === b.startSquare && a.endSquare === b.endSquare;
}

// Hit-test the rendered paths so bent knight arrows and flipped boards work too.
function hitArrow(event: MouseEvent, square: string, userArrows: Arrow[]) {
  const paths = Array.from(
    event.currentTarget.querySelectorAll<SVGPathElement>("path[marker-end]"),
  );
  const point = new DOMPoint(event.clientX, event.clientY);
  for (let i = userArrows.length - 1; i >= 0; i--) {
    const a = userArrows[i];
    if (a.endSquare === square || a.startSquare === square) return a;
    const path = paths.find((p) =>
      p
        .getAttribute("marker-end")
        ?.endsWith("-" + a.startSquare + "-" + a.endSquare + ")"),
    );
    const matrix = path?.getScreenCTM();
    if (
      path &&
      matrix &&
      path.isPointInStroke(point.matrixTransform(matrix.inverse()))
    )
      return a;
  }
}

export function useAnnotations(fen: string, engine: Arrow[] = []) {
  const [userArrows, draw] = useState<Arrow[]>([]);
  const [highlights, mark] = useState<string[]>([]);
  const start = useRef<string | undefined>(undefined);
  const [preview, show] = useState<Arrow>();
  function clear() {
    start.current = undefined;
    show(undefined);
    draw((old) => (old.length ? [] : old));
    mark((old) => (old.length ? [] : old));
  }
  useLayoutEffect(clear, [fen]);
  function arrow(event: MouseEvent): Arrow | undefined {
    const endSquare = squareAt(event);
    if (!start.current || !endSquare || endSquare === start.current) return;
    return {
      startSquare: start.current,
      endSquare,
      color: event.shiftKey
        ? "#49b761"
        : event.ctrlKey
          ? "#df5151"
          : event.altKey
            ? "#5599ff"
            : "#f18a25",
    };
  }
  const handlers = {
    onClickCapture(event: MouseEvent) {
      if (event.button === 0) clear();
    },
    onMouseDownCapture(event: MouseEvent) {
      if (event.button === 0) clear();
      if (event.button === 2) start.current = squareAt(event);
    },
    onMouseMoveCapture(event: MouseEvent) {
      if (!start.current || event.buttons !== 2) return;
      const next = arrow(event);
      if (next?.endSquare !== preview?.endSquare) show(next);
    },
    onMouseLeave() {
      start.current = undefined;
      show(undefined);
    },
    onMouseUpCapture(event: MouseEvent) {
      if (event.button !== 2 || !start.current) return;
      const square = squareAt(event);
      const next = arrow(event);
      start.current = undefined;
      show(undefined);
      if (!square) return;
      if (next) {
        if (engine.some((a) => same(a, next))) return;
        draw((old) =>
          old.some((a) => same(a, next))
            ? old.filter((a) => !same(a, next))
            : [...old, next],
        );
        return;
      }
      const hit = hitArrow(event, square, userArrows);
      if (hit) draw((old) => old.filter((a) => a !== hit));
      else
        mark((old) =>
          old.includes(square)
            ? old.filter((s) => s !== square)
            : [...old, square],
        );
    },
  };
  const manual = preview
    ? [...userArrows.filter((a) => !same(a, preview)), preview]
    : userArrows;
  return {
    handlers,
    clear,
    highlights,
    arrows: [
      ...engine,
      ...manual.filter((a) => !engine.some((b) => same(a, b))),
    ],
  };
}

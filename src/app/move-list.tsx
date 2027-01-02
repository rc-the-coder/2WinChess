import { GalleryHorizontal, LayoutGrid } from "lucide-react";
import {
  useLayoutEffect,
  useRef,
  useState,
  type RefObject,
  type ReactNode,
} from "react";

const min = 88,
  max = 380;
export function MoveList({
  strip,
  index,
  line,
  children,
}: {
  strip: RefObject<HTMLDivElement | null>;
  index: number;
  line: number;
  children: ReactNode;
}) {
  const [box, setBox] = useState(false);
  const [height, setHeight] = useState(150);
  const resize = useRef({ y: 0, height: 0 });
  const drag = useRef<{ x: number; left: number; id: number } | null>(null);
  const dragged = useRef(false);
  useLayoutEffect(() => {
    const el = strip.current!;
    let frame = 0,
      goal = 0;
    function follow() {
      cancelAnimationFrame(frame);
      frame = 0;
      const active = el.querySelector<HTMLElement>('[aria-current="step"]');
      el.scrollLeft =
        !box && active
          ? active.offsetLeft - (el.clientWidth - active.offsetWidth) / 2
          : 0;
      el.scrollTop =
        box && active
          ? active.offsetTop - (el.clientHeight - active.offsetHeight) / 2
          : 0;
    }
    function glide() {
      const distance = goal - el.scrollLeft;
      if (Math.abs(distance) < 3) {
        el.scrollLeft = goal;
        frame = 0;
        return;
      }
      el.scrollLeft += distance * 0.3;
      frame = requestAnimationFrame(glide);
    }
    function wheel(e: WheelEvent) {
      if (
        box ||
        e.ctrlKey ||
        Math.abs(e.deltaX) >= Math.abs(e.deltaY) ||
        e.shiftKey
      )
        return;
      const delta =
        e.deltaY *
        (e.deltaMode === 1 ? 18 : e.deltaMode === 2 ? el.clientWidth : 1);
      goal = Math.max(
        0,
        Math.min(
          el.scrollWidth - el.clientWidth,
          (frame ? goal : el.scrollLeft) + delta,
        ),
      );
      if (!frame && goal === el.scrollLeft) return;
      e.preventDefault();
      if (matchMedia("(prefers-reduced-motion: reduce)").matches)
        el.scrollLeft = goal;
      else if (!frame) frame = requestAnimationFrame(glide);
    }
    function stop() {
      cancelAnimationFrame(frame);
      frame = 0;
    }
    follow();
    const observer = new ResizeObserver(follow);
    observer.observe(el);
    el.addEventListener("wheel", wheel, { passive: false });
    el.addEventListener("pointerdown", stop);
    return () => {
      stop();
      observer.disconnect();
      el.removeEventListener("wheel", wheel);
      el.removeEventListener("pointerdown", stop);
    };
  }, [box, index, line, strip]);
  const label = box ? "Show horizontal moves" : "Show move list";
  const clamp = (value: number) =>
    setHeight(Math.min(max, Math.max(min, value)));
  return (
    <div className="moveDock">
      <div
        ref={strip}
        className={box ? "moves moveBox" : "moves moveStrip"}
        role="group"
        aria-label="Game moves"
        style={box ? { height } : undefined}
        onPointerDown={(e) => {
          dragged.current = false;
          const el = e.currentTarget;
          if (
            box ||
            e.button !== 0 ||
            e.pointerType === "touch" ||
            e.clientY - el.getBoundingClientRect().top >= el.clientHeight
          )
            return;
          drag.current = { id: e.pointerId, x: e.clientX, left: el.scrollLeft };
        }}
        onPointerMove={(e) => {
          const d = drag.current;
          if (!d || e.pointerId !== d.id || !(e.buttons & 1)) return;
          const dx = e.clientX - d.x;
          if (!dragged.current && Math.abs(dx) < 6) return;
          if (!dragged.current) {
            dragged.current = true;
            e.currentTarget.setPointerCapture(e.pointerId);
          }
          e.currentTarget.scrollLeft = d.left - dx;
        }}
        onPointerUp={() => {
          drag.current = null;
        }}
        onPointerCancel={() => {
          drag.current = null;
        }}
        onClickCapture={(e) => {
          if (dragged.current && e.detail) {
            e.preventDefault();
            e.stopPropagation();
          }
        }}
      >
        {children}
      </div>
      <button
        className="moveMode"
        title={label}
        aria-label={label}
        onClick={() => setBox(!box)}
      >
        {box ? <GalleryHorizontal size={17} /> : <LayoutGrid size={17} />}
      </button>
      {box && (
        <div
          role="separator"
          aria-label="Move list height"
          aria-valuemin={min}
          aria-valuemax={max}
          aria-valuenow={height}
          tabIndex={0}
          className="moveResize"
          onPointerDown={(e) => {
            e.currentTarget.setPointerCapture(e.pointerId);
            resize.current = { height, y: e.clientY };
          }}
          onPointerMove={(e) => {
            if (e.currentTarget.hasPointerCapture(e.pointerId))
              clamp(resize.current.height + e.clientY - resize.current.y);
          }}
          onKeyDown={(e) => {
            if (e.key === "ArrowUp" || e.key === "ArrowDown") {
              e.preventDefault();
              clamp(height + (e.key === "ArrowDown" ? 16 : -16));
            }
          }}
        />
      )}
    </div>
  );
}

import { playRatingCue } from "../lib/cues";
import { useSettings } from "../components/Preferences";
import { useLayoutEffect, useEffect, useState, useId, useRef } from "react";
import type { Rating } from "../lib/ratings";

export type MoveEffect = {
  analysisRequestId: number;
  plyIndex: number;
  replay: number;

  rating?: Rating;
};
function center(square: string, flipped: boolean) {
  const x = (square.charCodeAt(0) - 97) * 100 + 50,
    y = (8 - Number(square[1])) * 100 + 50;
  return flipped ? [800 - x, 800 - y] : [x, y];
}
const duration = { "9": 1550, "8": 1150, "7": 950 };
type Tier = keyof typeof duration;

function Spark({
  x,
  y,
  size,
  delay = 0,
}: {
  x: number;
  y: number;
  size: number;
  delay?: number;
}) {
  return (
    <g transform={"translate(" + x + " " + y + ") scale(" + size + ")"}>
      <path
        className="twinkle"
        style={{ animationDelay: delay + "ms" }}
        d="M0 -1 Q.1 -.1 .78 0 Q.1 .1 0 1 Q-.1 .1 -.78 0 Q-.1 -.1 0 -1Z"
      />
    </g>
  );
}

// Anchor to the rendered badge so flipped boards and small screens use the
// same alignment. Open inward when the diamond is against the right edge.
function StunningBanner({ flipped }: { flipped: boolean }) {
  const ref = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    const banner = ref.current,
      board = banner?.parentElement;
    const badge = board?.querySelector<HTMLElement>(
      '.squareSurface > [data-rating="9"]',
    );
    if (!board || !banner || !badge) return;
    const align = () => {
      const bounds = board.getBoundingClientRect(),
        icon = badge.getBoundingClientRect();
      const scale = board.clientWidth / bounds.width;
      const right = (icon.right - bounds.left) * scale;
      const openLeft = right + banner.offsetWidth + 6 > board.clientWidth;
      const x = openLeft
        ? (icon.left - bounds.left) * scale - banner.offsetWidth - 3
        : right + 3;
      const y =
        (icon.top + icon.height / 2 - bounds.top) * scale -
        banner.offsetHeight / 2;
      banner.style.left = Math.max(2, x) + "px";
      banner.style.top =
        Math.max(2, Math.min(y, board.clientHeight - banner.offsetHeight - 2)) +
        "px";
      banner.dataset.side = openLeft ? "left" : "right";
    };
    align();
    const observer = new ResizeObserver(align);
    observer.observe(board);
    observer.observe(banner);
    return () => observer.disconnect();
  }, [flipped]);
  return (
    <span aria-hidden="true" ref={ref} className="stunningBanner">
      Stunning!
    </span>
  );
}

// One keyed instance per review request and ply. Upgrades replace the current
// effect. A late result for a previous board cannot leave a timer or layer.
export function MoveSpotlight({
  rating,
  from,
  to,
  enabled,
  flipped,
}: Pick<MoveEffect, "rating"> & {
  from: string;
  to: string;
  enabled: boolean;
  flipped: boolean;
}) {
  const { prefs } = useSettings();
  const mask = useId();
  const overlay = useRef<SVGSVGElement>(null);
  const [played, mark] = useState<Tier>();
  const [show, set] = useState<Tier>();
  useEffect(() => {
    if (!enabled) {
      mark(undefined);
      set(undefined);
      return;
    }
    if (rating !== "7" && rating !== "8" && rating !== "9") return;
    if (played && rating <= played) return;
    mark(rating);
    set(rating);
  }, [enabled, rating, played]);
  useEffect(() => {
    if (!show) return;
    const timer = setTimeout(() => set(undefined), duration[show] + 1500);
    return () => clearTimeout(timer);
  }, [show]);
  useEffect(() => {
    if (enabled && (show === "8" || show === "9") && !prefs.muted)
      return playRatingCue(show, prefs);
  }, [enabled, show, prefs.muted, prefs.pack, prefs.mutedPacks]);
  useEffect(() => {
    if (!enabled || show !== "9") return;
    const zoom = overlay.current?.parentElement?.animate(
      [{ scale: "1" }, { scale: "1.018", offset: 0.38 }, { scale: "1" }],
      { duration: 690, delay: 140, easing: "ease-in-out" },
    );
    return () => zoom?.cancel();
  }, [enabled, show]);
  if (!enabled || !show) return null;
  const [x, y] = center(to, flipped),
    [a, b] = center(from, flipped);
  const angle = (Math.atan2(y - b, x - a) * 180) / Math.PI;
  const length = Math.hypot(y - b, x - a);
  const tip = length - 34;
  const sx = x + (x > 400 ? -34 : 30),
    sy = y + (x <= 400 || y < 100 ? 29 : -32);
  return (
    <>
      {" "}
      <svg
        ref={overlay}
        key={show}
        aria-hidden="true"
        className="impact"
        data-tier={show}
        onAnimationEnd={(event) => {
          if (event.target === event.currentTarget) set(undefined);
        }}
        viewBox="0 0 800 800"
        style={{ animationDuration: duration[show] + "ms" }}
      >
        {show === "9" && (
          <>
            {" "}
            <defs>
              <mask
                id={mask}
                maskUnits="userSpaceOnUse"
                x="0"
                y="0"
                width="800"
                height="800"
              >
                <rect width="800" height="800" fill="white" />
                <rect
                  x={a - 50}
                  y={b - 50}
                  width="100"
                  height="100"
                  fill="black"
                />
                <rect
                  x={x - 50}
                  y={y - 50}
                  width="100"
                  height="100"
                  fill="black"
                />
              </mask>
            </defs>
            <rect
              className="spotShade"
              width="800"
              height="800"
              mask={"url(#" + mask + ")"}
            />
            <g
              transform={"translate(" + a + " " + b + ") rotate(" + angle + ")"}
            >
              <path
                className="playedArrow"
                d={"M24 0 H" + tip + " m-15 -13 15 13 -15 13"}
              />
              <g>
                <path className="streak" pathLength="1" d={"M0 0 H" + length} />
                <path
                  className="streak echo"
                  pathLength="1"
                  d={"M0 7 L" + length + " -7"}
                />
              </g>
            </g>
            <g transform={"translate(" + x + " " + y + ") rotate(38)"}>
              <path className="impactCut" d="M-116 0 L-26 -5 L116 0 L20 5 Z" />
              <path
                className="impactCut glint"
                d="M-86 11 L-25 8 L75 11 L21 13 Z"
              />
            </g>
          </>
        )}
        {show === "8" && (
          <>
            <Spark x={sx} y={sy} size={30} />
            <Spark x={sx + 18} y={sy + 14} size={12} delay={85} />
            <Spark x={sx - 19} y={sy - 8} size={9} delay={125} />
          </>
        )}
        {show === "7" && <Spark x={sx} y={sy} size={18} />}
      </svg>
      {show === "9" && <StunningBanner flipped={flipped} />}{" "}
    </>
  );
}

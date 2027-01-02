import { useEffect, useMemo, useState } from "react";
import { request } from "../lib/account";
import {
  readTiming,
  pressure,
  clockText,
  type Timing,
} from "../lib/clock-report";
import type { GameRecord } from "../types/chess";
import type { MoveRecord } from "../lib/analysis-cache";

export function useTiming(game: GameRecord, active: boolean) {
  const local = useMemo(() => readTiming(game), [game]);
  const [remote, setRemote] = useState<{
    game: GameRecord;
    data: ReturnType<typeof readTiming>;
  }>();
  useEffect(() => {
    const source = game.source;
    if (!active || !source?.verified || local || remote?.game === game) return;
    let stale = false;
    request<Pick<GameRecord, "id" | "source" | "pgn">>("import", {
      url: source.url,
    })
      .then((fresh) => {
        const s = fresh.source;
        if (
          !s?.verified ||
          fresh.id !== game.id ||
          s.provider !== source.provider ||
          s.externalId !== source.externalId ||
          (["white", "black"] as const).some(
            (side) =>
              s[side]?.name.toLowerCase() !== source[side]?.name.toLowerCase(),
          )
        )
          return;
        return readTiming(game, fresh.pgn, s);
      })
      .catch(() => undefined)
      .then((data) => {
        if (!stale) setRemote({ game, data });
      });
    return () => {
      stale = true;
    };
  }, [game, active, local, remote]);
  return (
    local ??
    (remote?.game === game
      ? remote.data
      : active && game.source?.verified
        ? ("loading" as const)
        : undefined)
  );
}

function Gauge({ score }: { score?: number }) {
  const arc = "M10 60 A50 50 0 0 1 110 60";
  return (
    <>
      <svg viewBox="0 0 120 68" width="120" aria-hidden="true">
        <g fill="none" strokeWidth="8" strokeLinecap="round">
          <path d={arc} stroke="#353841" />
          {score !== undefined && score > 0 && (
            <path
              className="dialFill"
              d={arc}
              pathLength="100"
              stroke="currentColor"
              strokeDasharray="100"
              strokeDashoffset={100 - score}
            />
          )}
        </g>
        {Array.from({ length: 11 }, (_, i) => (
          <path
            key={i}
            transform={`rotate(${18 * i - 90} 60 60)`}
            d="M60 20v4"
            stroke="#9599a2"
          />
        ))}
        {score !== undefined && (
          <path
            className="needle"
            d="M57 60L60 26L63 60Z"
            fill="#fff"
            style={{ transform: `rotate(${score * 1.8 - 90}deg)` }}
          />
        )}
        <circle cx="60" cy="60" r="5" fill="currentColor" />
      </svg>
      <strong>
        {score === undefined ? "Pending" : score.toFixed(1) + "%"}
      </strong>
    </>
  );
}
export function ClockCard({
  clocks,
  game,
  timing,
  records,
  onJump,
}: {
  game: GameRecord;
  clocks?: Partial<Record<"white" | "black", number>>;
  timing?: Timing | "loading";
  records: (MoveRecord | undefined)[];
  onJump: (ply: number) => void;
}) {
  return (
    <section className="clockCard">
      <small>Premium feature &middot; Free for now</small>
      <h3>How did you play under time pressure?</h3>
      {!timing ? (
        <p>No verified move clocks available for this game.</p>
      ) : timing === "loading" ? (
        <p>Checking the original game for clocks...</p>
      ) : (
        <>
          <small>
            {timing.date && timing.date + " / "}Low time at{" "}
            {clockText(timing.threshold)} or less
          </small>
          <div className="clockSides">
            {(["white", "black"] as const).map((side) => {
              const { score, count, low, best, worst, lowest } = pressure(
                game,
                records,
                timing,
                side === "black",
              );
              const link = (text: string, m: typeof lowest) =>
                m && (
                  <button
                    title={m.accuracy.toFixed(1) + "% accuracy"}
                    onClick={() => onJump(m.ply)}
                  >
                    {text} &middot; {m.label}
                    <small>{clockText(m.left)} left</small>
                  </button>
                );
              return (
                <div key={side}>
                  <b>
                    {game.source?.[side]?.name ?? game[side]}
                    {clocks && (
                      <time className="nameTime">
                        {clocks[side] == null ? (
                          <>&mdash;</>
                        ) : (
                          clockText(clocks[side]!)
                        )}
                      </time>
                    )}
                  </b>
                  <Gauge score={score} />
                  <small>
                    {low} low-time / {count} scored
                  </small>
                  {low > 1 && best.accuracy !== worst?.accuracy ? (
                    <>
                      {link("Best", best)}
                      {link("Worst", worst)}
                    </>
                  ) : (
                    link("Lowest clock", lowest)
                  )}
                </div>
              );
            })}
          </div>
          <details>
            <summary>Clock-weighted accuracy</summary>
            <p>
              Each scored move counts once, rising to triple weight near zero.
              Low time starts at 20% of the starting clock, capped at 60
              seconds, or 30 seconds if unknown. Clocks are recorded after moves
              and may include increment. Best and worst compare accuracy under
              low time. Ties favor the lowest clock. Forced, pending and untimed
              moves are skipped.
            </p>
          </details>
        </>
      )}
    </section>
  );
}

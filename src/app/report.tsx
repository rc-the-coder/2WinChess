import { PlayerName } from "./player-name";
import { estimatedRating } from "../lib/game-rating";
import { useState } from "react";
import type { GameRecord } from "../types/chess";
import { ratingName, labels, type Rating } from "../lib/ratings";
import { moveAccuracy, clockText } from "../lib/clock-report";

import type { MoveRecord } from "../lib/analysis-cache";
import { RatingBadge } from "../components/RatingBadge";
const names = {
  ...labels,
  "9": ratingName("9"),
  "8": "Critical",
  "4": "Book",
  "1": "Awful",
};
const order: Rating[] = [
  "9",
  "8",
  "7",
  "6",
  "5",
  "4",
  "3",
  "2b",
  "2",
  "1",
  "forced",
];
function Avatar({ name, provider }: { name: string; provider?: string }) {
  const [failed, fail] = useState(false);
  return (
    <div className="playerAvatar">
      {name.slice(0, 2).toUpperCase()}
      {provider && !failed && (
        <img
          alt=""
          src={
            "/api/avatar?provider=" +
            provider +
            "&name=" +
            encodeURIComponent(name)
          }
          onError={() => fail(true)}
        />
      )}
    </div>
  );
}
function summary(values: number[], min: number, anchor?: number) {
  if (values.length < min) return "N/A";
  const accuracy = values.reduce((a, b) => a + b, 0) / values.length;
  return (
    <>
      <strong>{accuracy.toFixed(1)}%</strong>
      <small>Est. {estimatedRating(accuracy, anchor)}</small>
    </>
  );
}
export type RatingFilter = { rating: Rating; side: "white" | "black" };
export function Report({
  activeRatingFilter,
  onFilter,
  game,
  ratings,
  records,
  clocks,
}: {
  game: GameRecord;
  clocks?: Partial<Record<"white" | "black", number>>;
  activeRatingFilter?: RatingFilter;
  onFilter: (filter: RatingFilter, first: number) => void;

  ratings: (Rating | undefined)[];
  records: (MoveRecord | undefined)[];
}) {
  const verified = game.source?.verified === true;
  const players = (["white", "black"] as const).map((side, n) => {
    const counts = new Map<Rating, number[]>(),
      scores: number[][] = [[], [], [], []];
    game.moves.forEach((m, i) => {
      const [board, turn] = m.before.split(" ");
      if (turn !== (n ? "b" : "w")) return;
      const r = ratings[i];
      if (r) {
        if (!counts.has(r)) counts.set(r, []);
        counts.get(r)!.push(i + 1);
      }
      const record = records[i];
      if (!record?.countsForAccuracy || r === "forced") return;
      const accuracy = moveAccuracy(record, !!n);
      const phase =
        board.replace(/[^a-z]/gi, "").length <= 10 ? 3 : i < 20 ? 1 : 2;
      scores[0].push(accuracy);
      scores[phase].push(accuracy);
    });
    return {
      side,
      name: game.source?.[side]?.name ?? game[side],
      anchor: verified ? game.source?.[side]?.rating : undefined,
      rating:
        game.source?.[side]?.rating ??
        (n ? game.blackRating : game.whiteRating),
      counts,
      scores,
    };
  });
  return (
    <section className="gameReport">
      <div className="reportSource">
        {verified ? (
          <a href={game.source!.url} target="_blank" rel="noopener noreferrer">
            Verified &middot;{" "}
            {game.source!.provider === "chesscom" ? "Chess.com" : "Lichess"}{" "}
            &#8599;
          </a>
        ) : (
          "Unverified PGN"
        )}
      </div>
      <table>
        <thead>
          <tr>
            <th>Player</th>
            {players.map((p) => (
              <th key={p.side}>
                <Avatar
                  key={p.name}
                  name={p.name}
                  provider={verified ? game.source?.provider : undefined}
                />
                <PlayerName game={game} side={p.side} />
                {clocks && (
                  <time className="nameTime">
                    {clocks[p.side] == null ? (
                      <>&mdash;</>
                    ) : (
                      clockText(clocks[p.side]!)
                    )}
                  </time>
                )}
                <small>
                  {p.side} &middot; {p.rating ?? "Unrated"}
                </small>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {["Overall", "Opening", "Middlegame", "Endgame"].map((name, i) => (
            <tr key={name}>
              <th>{name}</th>
              {players.map((p) => (
                <td key={p.side}>
                  {summary(p.scores[i], i ? 3 : 1, p.anchor)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      <p>
        Accuracy % &middot;{" "}
        {verified ? "Estimated (Elo-anchored)" : "Estimated (accuracy only)"}
        <br />
        {ratings.filter(Boolean).length} / {ratings.length} moves classified
      </p>
      <table>
        <thead>
          <tr>
            <th>Moves</th>
            <th>White</th>
            <th>Black</th>
          </tr>
        </thead>
        <tbody>
          {order.map((r) => (
            <tr key={r}>
              <th>
                <RatingBadge rating={r} /> {names[r]}
              </th>
              {players.map((p) => (
                <td key={p.side}>
                  {p.counts.has(r) ? (
                    <button
                      className="reportCount"
                      data-tier={r}
                      aria-pressed={
                        activeRatingFilter?.rating === r &&
                        activeRatingFilter.side === p.side
                      }
                      title={
                        activeRatingFilter?.rating === r &&
                        activeRatingFilter.side === p.side
                          ? "Clear highlight"
                          : "Jump to first " +
                            p.side +
                            " move and highlight all " +
                            names[r] +
                            " moves"
                      }
                      aria-label={
                        "Jump to first " + p.side + " " + names[r] + " move"
                      }
                      onClick={() =>
                        onFilter(
                          { rating: r, side: p.side },
                          p.counts.get(r)![0],
                        )
                      }
                    >
                      {p.counts.get(r)!.length}
                    </button>
                  ) : (
                    <span className="emptyCount">0</span>
                  )}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      <details>
        <summary>How estimates work</summary>
        <p>
          Accuracy averages move scores based on lost winning chances. Forced
          and pending moves are excluded. Phase scores require three evaluated
          decisions per side. The first 20 plies are opening unless ten or fewer
          pieces remain, which starts the endgame. Estimates use a curved
          400-2600 accuracy scale. Verified games blend 75% of each player's
          provider rating at game time with 25% of the accuracy estimate, within
          300 points of that rating. Unverified games use accuracy alone.
        </p>
      </details>
    </section>
  );
}

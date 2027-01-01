import { PlayerName } from "./player-name";
import { useState, useRef } from "react";
import { resolveGameInput } from "../lib/chesscom";
import { message, type Profile } from "../lib/account";
import type { GameRecord } from "../types/chess";
export function RecentGames({
  profile,
  games,
  choose,
}: {
  profile: Profile;
  games: GameRecord[];
  choose: (game: GameRecord) => Promise<void>;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [records, list] = useState<GameRecord[]>([]),
    [error, say] = useState(""),
    [busy, wait] = useState(false);
  async function run(fn: () => Promise<void>) {
    wait(true);
    say("");
    try {
      await fn();
    } catch (e) {
      say(message(e));
    } finally {
      wait(false);
    }
  }
  return (
    <>
      <button
        className="recentTrigger"
        onClick={() => dialog.current?.showModal()}
      >
        Recent games
      </button>
      <dialog ref={dialog} className="accountDialog">
        <div className="row">
          <h2>Recent games</h2>
          <button onClick={() => dialog.current?.close()}>Close</button>
        </div>
        <p>Choose a public profile, then select a game to import and review.</p>
        {profile.tracked.map((t) => {
          const li = t.platform === "lichess",
            key = (li ? "lichess:" : "") + t.usernameLower;
          return (
            <button
              disabled={busy}
              key={key}
              onClick={() =>
                run(async () => {
                  list([]);
                  list((await resolveGameInput(key, games)).slice(0, 20));
                })
              }
            >
              {li ? "Lichess" : "Chess.com"} / {t.usernameLower}{" "}
              {t.isPrimary ? "(Primary)" : ""}
            </button>
          );
        })}
        <p role="status">{busy ? "Loading..." : error}</p>
        <div className="drillList">
          {records.map((g) => (
            <button
              key={g.id}
              disabled={busy}
              onClick={() =>
                run(async () => {
                  await choose(g);
                  dialog.current?.close();
                })
              }
            >
              <PlayerName game={g} side="white" /> vs{" "}
              <PlayerName game={g} side="black" /> &middot; {g.result} &middot;{" "}
              {g.moves.length} plies
            </button>
          ))}
        </div>
      </dialog>
    </>
  );
}

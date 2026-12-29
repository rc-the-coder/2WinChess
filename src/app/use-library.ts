import { useState, useEffect, useRef, useCallback } from "react";
import { request, message, type Identity } from "../lib/account";
import {
  initial,
  isTemporary,
  load,
  merge,
  ownerKey,
  save,
  type Patch,
} from "../lib/library";
import { resolveGameInput } from "../lib/chesscom";
import type { MissPuzzle } from "../types/chess";
export function useLibrary() {
  const [identity, set] = useState<Identity>({
    configured: false,
    resend: false,
  });
  const [owner, scope] = useState(""),
    [lib, update] = useState(initial),
    [warning, warn] = useState("");
  const known = useRef(new Set<string>());
  useEffect(() => {
    let live = true;
    async function start() {
      const auth = await request("account"),
        key = ownerKey(auth.profile);
      if (live) set(auth);
      const data = await load(key);
      if (!live) return;
      known.current = new Set(data.misses.map((m) => m.id));
      if (isTemporary(key))
        warn(
          "Browser storage is unavailable. Changes will only last for this tab.",
        );
      scope(key);
      update(data);
    }
    start().catch((e) => {
      if (live) warn(message(e));
    });
    function sync(e: StorageEvent) {
      if (e.key === "2win:identity") location.reload();
    }
    addEventListener("storage", sync);
    return () => {
      live = false;
      removeEventListener("storage", sync);
    };
  }, []);
  const append = useCallback(
    async (patch: Patch) => {
      if (!owner)
        throw Error("Account storage is still loading. Please try again.");
      await save(owner, patch);
      update((v) => merge(v, patch));
    },
    [owner],
  );
  const addMiss = useCallback(
    (puzzle: MissPuzzle) => {
      if (!owner || known.current.has(puzzle.id)) return;
      known.current.add(puzzle.id);
      append({ misses: [puzzle] }).catch((e) => {
        known.current.delete(puzzle.id);
        warn(message(e));
      });
    },
    [owner, append],
  );
  async function solve(id: string) {
    if (!lib.solved.includes(id))
      await append({ solved: [id] }).catch((e) => warn(message(e)));
  }
  async function importGame(value: string, month?: string) {
    const games = await resolveGameInput(value, lib.games, month);
    const fresh = games.filter(
      (game) => !lib.games.some((g) => g.id === game.id),
    );
    if (fresh.length) await append({ games: fresh });
    return games[0].id;
  }
  return { identity, lib, owner, warning, addMiss, solve, importGame };
}

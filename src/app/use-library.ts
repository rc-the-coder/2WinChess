import { recentMisses } from "../lib/daily-misses";
import { useState, useEffect, useRef, useCallback } from "react";
import { request, message, type Identity } from "../lib/account";
import {
  initial,
  dailyMisses,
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
  const queue = useRef(Promise.resolve());
  const known = useRef(new Set<string>());
  useEffect(() => {
    let live = true;
    let identified = false;
    async function start() {
      try {
        const notification = sessionStorage.getItem("2win:syncWarning");
        if (notification) {
          warn(notification);
          sessionStorage.removeItem("2win:syncWarning");
        }
      } catch {}
      const auth = await request("account"),
        key = ownerKey(auth.profile);
      if (!live) return;
      set(auth);
      identified = !!auth.profile;
      let data = await load(key);
      if (!auth.profile?.premium && !data.misses.length && data.games.length) {
        const candidates = await recentMisses(key, data.games);
        if (live && candidates.length)
          data = { ...data, ...(await dailyMisses(key, candidates)) };
      }
      if (!live) return;
      known.current = new Set(data.misses.map((m) => m.id));
      if (isTemporary(key))
        warn(
          "Browser storage is unavailable. Changes will only last for this tab.",
        );
      scope(key);
      update(data);
    }
    start().catch(async (e) => {
      if (live) {
        warn(message(e));
        if (!identified) {
          const key = ownerKey();
          const data = await load(key).catch(() => initial);
          if (live) {
            set({ configured: true, resend: false });
            scope(key);
            update(data);
          }
        }
      }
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
  const premium = identity.profile?.premium === true;
  const addMiss = useCallback(
    (batch: MissPuzzle[]) => {
      if (!owner) return;
      const fresh = batch.filter((m) => !known.current.has(m.id));
      if (!fresh.length) return;
      for (const m of fresh) known.current.add(m.id);
      queue.current = queue.current
        .then(async () => {
          const daily = await dailyMisses(owner, fresh.slice(-100));
          update((v) => ({ ...v, ...daily }));
        })
        .catch((e) => {
          for (const m of fresh) known.current.delete(m.id);
          warn(message(e));
        });
    },
    [owner],
  );
  useEffect(() => {
    if (!owner || premium) return;
    let live = true;
    const refresh = async () => {
      await queue.current;
      let daily = await dailyMisses(owner, []);
      if (!live) return;
      if (daily.missDay !== lib.missDay && !daily.misses.length) {
        const candidates = await recentMisses(owner, lib.games);
        if (live && candidates.length)
          daily = await dailyMisses(owner, candidates);
      }
      if (!live) return;
      if (daily.missDay !== lib.missDay)
        known.current = new Set(daily.misses.map((m) => m.id));
      update((v) => ({ ...v, ...daily }));
    };
    const run = () => void refresh().catch((e) => warn(message(e)));
    const midnight = new Date();
    midnight.setUTCHours(24, 0, 0, 250);
    const timer = setTimeout(run, midnight.getTime() - Date.now());
    window.addEventListener("focus", run);
    return () => {
      live = false;
      clearTimeout(timer);
      window.removeEventListener("focus", run);
    };
  }, [owner, premium, lib.missDay, lib.games]);
  async function solve(id: string) {
    if (!lib.solved.includes(id))
      await append({ solved: [id] }).catch((e) => warn(message(e)));
  }
  async function importGame(value: string, month?: string) {
    const games = await resolveGameInput(value, lib.games, month);
    return importRecords(games);
  }
  async function importRecords(games: typeof lib.games) {
    const fresh = games.filter(
      (game) =>
        !lib.games.some(
          (g) =>
            g.id === game.id &&
            (!game.source || game.source.signature === g.source?.signature),
        ),
    );
    if (fresh.length) await append({ games: fresh });
    return games[0].id;
  }
  return {
    setIdentity: set,
    identity,
    lib,
    owner,
    warning,
    addMiss,
    solve,
    importRecords,
    importGame,
  };
}

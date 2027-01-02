import { starter } from "./starter";
import { get, update, del } from "idb-keyval";
import { samples, misses, parseGame } from "./data";
import { request, type Profile } from "./account";
import type { GameRecord, MissPuzzle } from "../types/chess";
export type Library = {
  missDay?: string;
  games: GameRecord[];
  misses: MissPuzzle[];
  solved: string[];
};
export type Patch = Partial<Library>;
export const demoLibrary: Library = { games: samples, misses, solved: [] };
export const initial: Library = { games: [], misses: [], solved: [] };
const empty: Library = { games: [], misses: [], solved: [] };
const parsed = new Map<string, GameRecord>();
const memory = new Map<string, Library>();
export function isTemporary(owner: string) {
  return memory.has(owner);
}
let temporary = "";
export function ownerKey(profile?: Profile) {
  if (profile) return "user:" + profile.userId;
  try {
    let id = localStorage.getItem("2win:deviceId");
    if (!id) {
      id = crypto.randomUUID();
      localStorage.setItem("2win:deviceId", id);
    }
    return "guest:" + id;
  } catch {
    return (temporary ||= "guest:" + crypto.randomUUID());
  }
}
export function merge(lib: Library, patch: Patch): Library {
  const add = <T extends { id: string }>(a: T[], b: T[] = []) => [
    ...new Map([...b, ...a].map((v) => [v.id, v])).values(),
  ];
  const incoming = new Map(patch.games?.map((g) => [g.id, g]));
  return {
    missDay: patch.missDay ?? lib.missDay,
    // A reimport can supply a new signed source for an existing game.
    games: [
      ...incoming.values(),
      ...lib.games.filter((g) => !incoming.has(g.id)),
    ],
    misses: add(lib.misses, patch.misses),
    solved: [...new Set([...lib.solved, ...(patch.solved ?? [])])],
  };
}
const guestKey = (owner: string) => "library:" + owner;
async function guest(owner: string) {
  const key = guestKey(owner);
  const stored = await get<Library>(key).catch(() => {
    memory.set(owner, memory.get(owner) ?? empty);
    return memory.get(owner);
  });
  if (stored) return stored;
  if (temporary === owner) {
    memory.set(owner, empty);
    return empty;
  }
  const raw = localStorage.getItem("2win:v1");
  if (!raw) return empty;
  const legacy = JSON.parse(raw) as Library;
  const data = {
    ...legacy,
    games: legacy.games.filter((g) => !samples.some((s) => s.id === g.id)),
    misses: [],
  };
  await update(key, (v) => v ?? data);
  localStorage.removeItem("2win:v1");
  return data;
}
export async function load(owner: string) {
  if (owner.startsWith("guest:")) {
    const data = await guest(owner),
      games = [...data.games];
    const signed = games.flatMap((g, i) => (g.source ? [i] : []));
    for (let start = 0; start < signed.length; start += 20) {
      const batch = signed.slice(start, start + 20);
      const sources = await request<GameRecord["source"][]>("import", {
        check: batch.map((i) => {
          const { id, pgn, source } = games[i];
          return { id, pgn, source };
        }),
      }).catch(() => []);
      batch.forEach((i, j) => {
        const g = games[i];
        games[i] = parseGame(g.pgn, g.id, sources[j] ?? undefined);
      });
    }
    return { ...data, games, ...(await dailyMisses(owner, [])) };
  }
  const data = await request<Library & { ownerKey: string }>("library");
  if (data.ownerKey !== owner)
    throw Error("Account changed. Reload this page.");
  const games: GameRecord[] = [];
  for (const { id, pgn, source } of data.games) {
    const key = owner + "|" + id;
    let record = parsed.get(key);
    if (
      !record ||
      record.pgn !== pgn ||
      record.source?.signature !== source?.signature
    ) {
      record = parseGame(pgn, id, source);
      parsed.set(key, record);
      if (games.length % 10 === 9)
        await new Promise((resolve) => setTimeout(resolve, 0));
    }
    games.push(record);
  }
  return merge(initial, { ...data, games });
}
export async function save(owner: string, patch: Patch) {
  if (memory.has(owner)) {
    memory.set(owner, merge(memory.get(owner)!, patch));
    return;
  }
  if (owner.startsWith("guest:"))
    return update<Library>(guestKey(owner), (v) => merge(v ?? empty, patch));
  const games = (patch.games ?? [])
    .map(({ id, pgn, source }) => ({ id, pgn, source }))
    .reverse();
  const puzzles = [...(patch.misses ?? [])].reverse();
  for (let i = 0; i < Math.max(1, games.length, puzzles.length); i += 20) {
    await request("library", {
      ownerKey: owner,
      games: games.slice(i, i + 20),
      misses: puzzles.slice(i, i + 20),
      solved: i ? [] : patch.solved,
    });
  }
  for (const game of patch.games ?? []) parsed.set(owner + "|" + game.id, game);
}
export async function migrateGuest(profile: Profile) {
  const source = ownerKey(),
    target = ownerKey(profile);
  const data = await guest(source);
  await save(target, { ...data, solved: [] });
  const recent = await load(target);
  const solved = data.solved.filter(
    (id) => starter.has(id) || recent.misses.some((m) => m.id === id),
  );
  if (solved.length)
    await request("library", { ownerKey: target, solved, guestProgress: true });
  if (memory.delete(source)) return;
  await del(guestKey(source));
  localStorage.setItem("2win:deviceId", crypto.randomUUID());
}
export async function hasGuest() {
  const d = await guest(ownerKey());
  return !!(d.games.length || d.misses.length || d.solved.length);
}

export type DailyMisses = { misses: MissPuzzle[]; missDay: string };
export async function dailyMisses(
  owner: string,
  misses: MissPuzzle[],
): Promise<DailyMisses> {
  if (!owner.startsWith("guest:"))
    return request<DailyMisses>(
      "miss-puzzles",
      misses.length ? { ownerKey: owner, misses } : undefined,
    );
  const today = new Date().toISOString().slice(0, 10);
  let result: DailyMisses = { misses: [], missDay: today };
  function claim(previous: Library = empty) {
    const active =
      previous.missDay && previous.missDay !== today
        ? []
        : previous.misses.slice(0, 5);
    const free = 5 - active.length;
    const incoming = [
      ...new Map(
        [...misses]
          .reverse()
          .filter((m) => !active.some((x) => x.id === m.id))
          .map((m) => [m.id, m]),
      ).values(),
    ].slice(0, free);
    result = { misses: [...incoming, ...active], missDay: today };
    return { ...previous, ...result };
  }
  if (memory.has(owner)) memory.set(owner, claim(memory.get(owner)));
  else await update<Library>(guestKey(owner), claim);
  return result;
}

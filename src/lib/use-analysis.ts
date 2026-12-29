import { useEffect, useMemo, useState } from "react";
import { getMany, set } from "idb-keyval";
import { Chess } from "chess.js";
import { Stockfish } from "./stockfish";
import { formatPvSan } from "./review";
import { score, type Analysis } from "./ratings";
import { allowedDepth } from "./engine-tier";
const cache = new Map<string, Analysis>();
const hydrated = new Set<string>();
function put(key: string, a: Analysis) {
  cache.set(key, a);
  if (!a.mock) void set(key, a).catch(() => {});
}
export function useAnalysis(
  owner: string,
  id: string,
  fens: string[],
  index: number,
  target: number,
) {
  const depth = allowedDepth(target);
  const keys = useMemo(
    () => fens.map((fen, i) => ["sf19-v3", depth, owner, id, i, fen].join("|")),
    [owner, id, fens, depth],
  );
  const [, render] = useState(0);
  const [previous, hold] = useState<ReturnType<typeof score>>();
  const selected = cache.get(keys[index]);
  useEffect(() => {
    const s = score(selected);
    if (s) hold(s);
  }, [selected]);
  useEffect(() => {
    let active = true;
    const engine = new Stockfish();
    const refresh = () => render((n) => n + 1);
    async function run() {
      const missing = keys.filter((k) => !hydrated.has(k));
      if (missing.length) {
        const values = await getMany<Analysis>(missing).catch(() => []);
        if (!active) return;
        missing.forEach((key, i) => {
          hydrated.add(key);
          if (values[i]) cache.set(key, values[i]);
        });
        refresh();
      }
      // Prioritize the current position and both neighbors before the rest of the line.
      const order = [
        ...new Set([index, index - 1, index + 1, ...keys.map((_, i) => i)]),
      ];
      for (const i of order) {
        const key = keys[i];
        if (!active || !key || cache.has(key)) continue;
        const fen = fens[i],
          position = new Chess(fen);
        if (position.isCheckmate() || position.isStalemate()) {
          put(key, {
            mock: false,
            lines: [],
            terminal: position.isCheckmate()
              ? { mateIn: position.turn() === "w" ? -0 : 0 }
              : { cp: 0 },
          });
        } else {
          const { mock, lines, limit } = await engine.analyze(fen, { depth });
          if (!active) return;
          put(key, {
            mock,
            limit,
            lines: lines.map(({ rank, cp, mateIn, pv }) => ({
              rank,
              cp,
              mateIn,
              san: formatPvSan(fen, pv),
            })),
          });
          if (mock) {
            refresh();
            return;
          }
        }
        refresh();
      }
    }
    void run().catch(() => {});
    return () => {
      active = false;
      engine.stop();
    };
  }, [keys, fens, index, depth]);
  return {
    analysis: selected,
    evaluation: score(selected) ?? previous ?? {},
    pending: !selected && hydrated.has(keys[index]),
    positions: keys.map((k) => cache.get(k)),
  };
}

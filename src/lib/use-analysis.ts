import { missingAcceptances } from "./stunning";
import { useEffect, useMemo, useState } from "react";
import { Chess } from "chess.js";
import { Stockfish, quickDepth } from "./stockfish";
import { formatPvSan } from "./review";
import { playedUci, savedRating, score, type Analysis } from "./ratings";
import {
  AnalysisCache,
  positionKey,
  matchedKey,
  reached,
  reviewDepth,
  type DepthMode,
} from "./analysis-cache";
import { openingAt } from "./openings";
import type { ReviewMove } from "../types/chess";
const engine = new Stockfish();
export function useAnalysis(
  owner: string,
  variationId: string,
  moves: ReviewMove[],
  fens: string[],
  index: number,
  mode: DepthMode,
) {
  const store = useMemo(() => {
    const cache = new AnalysisCache();
    return {
      cache,
      ready:
        typeof window === "undefined" ? Promise.resolve() : cache.load(owner),
    };
  }, [owner]);
  const { cache } = store;
  const plans = useMemo(
    () =>
      fens.map((fen, i) => {
        const depth = reviewDepth(fen, i, mode);
        return {
          fen,
          depth,
          key: positionKey(fen, depth),
          fast: positionKey(fen, quickDepth),
        };
      }),
    [fens, mode],
  );
  // One focused request spans all quick, matching and MultiPV worker searches.
  // Cached navigation also starts a new request, even without worker traffic.
  const [focusRequest, setFocusRequest] = useState({
    plans,
    index,
    variationId,
    id: 1,
  });
  if (
    focusRequest.plans !== plans ||
    focusRequest.index !== index ||
    focusRequest.variationId !== variationId
  ) {
    setFocusRequest({ plans, index, variationId, id: focusRequest.id + 1 });
  }
  const [loaded, markLoaded] = useState<AnalysisCache>();
  const [tick, render] = useState(0);
  const [previous, hold] = useState<ReturnType<typeof score>>();

  const { positions, records, ratings } = useMemo(() => {
    const targets = plans.map((p) =>
      score(cache.get(p.key)) ? p.depth : quickDepth,
    );
    const positions = plans.map((p, i) =>
      cache.get(positionKey(p.fen, targets[i])),
    );
    const records = moves.map((m, i) =>
      cache.record(m, variationId, targets[i], !!openingAt(m.after)),
    );
    return {
      positions,
      records,
      ratings: records.map((r, i) => r?.rating ?? savedRating(moves[i])),
    };
  }, [plans, cache, moves, tick, loaded, variationId]);
  const selected = positions[index];
  const record = records[index];
  useEffect(() => {
    if (process.env.NODE_ENV !== "development" || !record) return;
    const bestMove = selected?.bestMoveUci;
    const depthBefore = reached(
      selected,
      selected === cache.get(plans[index].key)
        ? plans[index].depth
        : quickDepth,
    );
    const pvMove = selected?.lines[0]?.san.split(" ")[0];
    let pvUci: string | undefined;
    try {
      if (pvMove)
        pvUci = new Chess(plans[index].fen).move(pvMove, { strict: true }).lan;
    } catch {
      /* Invalid PV is reported with the record below. */
    }
    const depthAfter = record.ratingDepth;
    const { rating, playedMoveUci } = record;
    const slowMate = record.evalBefore.mateIn !== undefined;
    if (
      pvUci !== bestMove ||
      bestMove !== record.bestMoveUci ||
      depthBefore !== depthAfter ||
      record.variationId !== variationId ||
      (bestMove === playedMoveUci &&
        (rating === "1" || (!slowMate && ["2", "3", "2b"].includes(rating)))) ||
      (bestMove !== playedMoveUci && ["7", "8", "9"].includes(rating))
    ) {
      console.error("Review PV / rating mismatch", {
        fen: plans[index].fen,
        variationId,
        depthBefore,
        depthAfter,
        bestMove,
        rating,
      });
    }
  }, [index, selected, plans, record, variationId, cache, moves]);
  useEffect(() => {
    const s = score(selected);
    if (s) hold(s);
  }, [selected]);
  useEffect(() => {
    let active = true,
      dirty = false;
    const flush = () => {
      if (dirty) {
        cache.save(owner);
        dirty = false;
      }
    };
    const interval = setInterval(flush, 1200);
    window.addEventListener("pagehide", flush);
    async function search(i: number, fast: boolean, matchDepth?: number) {
      const p = plans[i];
      if (!active || !p) return;
      const { fen, key, depth } = p;
      const full = cache.get(key),
        quick = cache.get(p.fast);
      if (
        matchDepth === undefined &&
        ((!fast && full && !full.mock) ||
          quick?.terminal ||
          (fast && quick && !quick.mock))
      )
        return;
      const game = new Chess(fen);
      let result: Analysis;
      if (game.isCheckmate() || game.isDraw()) {
        result = {
          mock: false,
          lines: [],
          terminal: game.isCheckmate()
            ? { mateIn: game.turn() === "w" ? -0 : 0 }
            : { cp: 0 },
        };
      } else {
        const { mock, lines, limit } = await engine.analyze(fen, {
          depth,
          fast,
          multipv: fast || matchDepth !== undefined ? 1 : 3,
          matchDepth,
        });
        if (!active) return;
        if (mock && quick && !quick.mock) return;
        result = {
          mock,
          limit,
          depth: lines[0]?.depth,
          bestMoveUci: mock ? undefined : lines[0]?.pv[0],
          lines: lines
            .filter((l) => l.depth === lines[0]?.depth)
            .map(({ rank, cp, mateIn, pv }) => ({
              rank,
              cp,
              mateIn,
              pv,
              san: formatPvSan(fen, pv),
            })),
        };
      }
      if (matchDepth !== undefined) {
        if (result.mock || (!result.terminal && result.depth !== matchDepth))
          return;
        cache.put(matchedKey(fen, matchDepth), result);
      } else cache.put(fast ? p.fast : key, result);
      dirty = true;
      render((n) => n + 1);
      return result.mock;
    }

    async function pair(i: number) {
      if (!active || !plans[i + 1] || i < 0) return;
      const p = plans[i],
        full = cache.get(p.key);
      const target = score(full) ? p.depth : quickDepth;
      const before = target === quickDepth ? cache.get(p.fast) : full;
      if (!score(before) || before?.terminal) return;
      const depth = reached(before, target);
      if (!cache.matched(plans[i + 1].fen, target, depth))
        await search(i + 1, false, depth);
    }
    async function focus() {
      if (await search(index, false)) return true;
      if (index > 0 && active) {
        if (await search(index - 1, false)) return true;
        await pair(index - 1);
      }
      await pair(index);
    }
    async function verifyOffers(i: number) {
      const m = moves[i],
        p = plans[i];
      if (!m || !active) return;
      const full = cache.get(p.key);
      const target = score(full) ? p.depth : quickDepth;
      const before = target === quickDepth ? cache.get(p.fast) : full;
      if (!before || before.bestMoveUci !== playedUci(m)) return;
      const record = cache.record(m, variationId, target, !!openingAt(m.after));
      if (!record || !["7", "8", "4"].includes(record.rating)) return;
      const depth = record.ratingDepth,
        fen = m.after;
      const child = cache.matched(fen, target, depth);
      if (!child || child.terminal) return;
      const key =
        cache.get(positionKey(fen, target)) === child
          ? positionKey(fen, target)
          : matchedKey(fen, depth);
      const extra = [...(child.acceptances ?? [])];
      for (const searchMove of missingAcceptances(m, child)) {
        if (!active) return;
        const result = await engine.analyze(fen, {
          depth: target,
          matchDepth: depth,
          fast: target === quickDepth,
          multipv: 1,
          searchMove,
        });
        const line = result.lines[0];
        if (!active || result.mock) return;
        if (line?.depth !== depth || line.pv[0] !== searchMove) continue;
        extra.push({ ...line, san: formatPvSan(fen, line.pv) });
      }
      if (
        extra.length !== (child.acceptances?.length ?? 0) &&
        cache.get(key) === child
      ) {
        cache.put(key, { ...child, acceptances: extra });
        dirty = true;
        render((n) => n + 1);
      }
    }
    async function run() {
      await store.ready;
      if (!active) return;
      markLoaded(cache);
      const focusAt = performance.now() + 260;
      let focused = false;
      for (const i of new Set([index, index - 1, index + 1, ...plans.keys()])) {
        if (!active) return;
        if (!focused && performance.now() >= focusAt) {
          focused = true;
          if (await focus()) return;
        }
        if (await search(i, true)) return;
        if (i > 0) await pair(i - 1);
      }
      if (!focused && active) {
        await new Promise((r) =>
          setTimeout(r, Math.max(0, focusAt - performance.now())),
        );
        if (active) await focus();
      }
      for (const i of new Set([index - 1, index, ...moves.keys()])) {
        if (!active) return;
        await verifyOffers(i);
      }
    }
    void run().catch((error) => {
      if (active && error.name !== "AbortError") console.error(error);
    });
    return () => {
      active = false;
      engine.stop();
      clearInterval(interval);
      window.removeEventListener("pagehide", flush);
      flush();
    };
  }, [store, cache, owner, plans, index, moves, variationId]);
  return {
    analysisRequestId: focusRequest.id,
    analysis: selected,
    before: positions[index - 1],
    evaluation: score(selected) ?? previous ?? {},
    pending: !selected && loaded === cache,
    ratings,
    records,
    target: plans[index].depth,
  };
}

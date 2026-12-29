import { Chess } from "chess.js";
import { allowedDepth } from "./engine-tier";
export type Evaluation = { cp?: number; mateIn?: number };
export function whiteScore(
  type: string,
  value: number,
  turn: "w" | "b",
): Evaluation {
  const signed = turn === "w" ? value : -value;
  return type === "mate" ? { mateIn: signed } : { cp: signed };
}
export function formatEval(cp?: number, mateIn?: number) {
  if (mateIn !== undefined)
    return (
      (mateIn < 0 || Object.is(mateIn, -0) ? "-" : "") + "M" + Math.abs(mateIn)
    );
  return cp === undefined ? "—" : (cp > 0 ? "+" : "") + (cp / 100).toFixed(2);
}
export function whitePercent({ cp = 0, mateIn }: Evaluation) {
  if (mateIn !== undefined)
    return mateIn < 0 || Object.is(mateIn, -0) ? 0 : 100;
  return 100 / (1 + Math.exp(-cp / 250));
}
type Line = Evaluation & { rank: number; depth: number; pv: string[] };
export type SearchLimit = {
  reached: number;
  target: number;
  timeCapSeconds?: number;
};
type Analysis = { mock: boolean; lines: Line[]; limit?: SearchLimit };
const timeCapSeconds = 180;
export class Stockfish {
  private cancel?: () => void;
  stop() {
    this.cancel?.();
  }
  analyze(
    fen: string,
    { depth = 18, multipv = 3 }: { depth?: number; multipv?: 1 | 2 | 3 } = {},
  ): Promise<Analysis> {
    this.stop();
    const game = new Chess(fen);
    const target = allowedDepth(depth);
    const count = Math.max(1, Math.min(3, Math.floor(multipv) || 1));
    return new Promise((resolve, reject) => {
      let worker: Worker | undefined;
      const lines = new Map<number, Line>();
      const cleanup = () => {
        clearTimeout(timer);
        worker?.terminate();
        this.cancel = undefined;
      };
      const fallback = (limit?: SearchLimit) => {
        cleanup();
        resolve({
          mock: true,
          limit,
          lines: game
            .moves({ verbose: true })
            .slice(0, count)
            .map((m, i) => ({
              rank: i + 1,
              depth: 0,
              pv: [m.lan],
            })),
        });
      };
      const finish = (timedOut = false) => {
        const reached = lines.get(1)?.depth ?? 0;
        const limit =
          timedOut || reached < target
            ? {
                reached,
                target,
                timeCapSeconds: timedOut ? timeCapSeconds : undefined,
              }
            : undefined;
        if (!reached) return fallback(limit);
        cleanup();
        resolve({
          mock: false,
          lines: [...lines.values()].sort((a, b) => a.rank - b.rank),
          limit,
        });
      };
      const timer = setTimeout(() => finish(true), timeCapSeconds * 1000);
      this.cancel = () => {
        cleanup();
        reject(new DOMException("Stopped", "AbortError"));
      };
      try {
        worker = new Worker("/engine/stockfish-19-lite-single.js");
        worker.onerror = () => fallback();
        const send = (s: string) => worker?.postMessage(s);
        worker.onmessage = ({ data }: { data: string }) => {
          if (data === "uciok") {
            send("setoption name MultiPV value " + count);
            send("isready");
          }
          if (data === "readyok") {
            send("position fen " + fen);
            send("go depth " + target);
          }
          const match = data.match(
            /info depth (\d+).* multipv (\d+) score (cp|mate) (-?\d+).* pv (.+)/,
          );
          if (match) {
            const [, d, n, type, value, pv] = match;
            lines.set(+n, {
              depth: +d,
              rank: +n,
              ...whiteScore(type, +value, game.turn()),
              pv: pv.trim().split(" "),
            });
          }
          if (data.startsWith("bestmove")) finish();
        };
        send("uci");
      } catch {
        fallback();
      }
    });
  }
}

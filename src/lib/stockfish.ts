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

export class Stockfish {
  private worker?: Worker;
  private analysisRequestId = 0;
  private cancel?: () => void;
  private draining?: Promise<void>;
  private reset() {
    this.worker?.terminate();
    this.worker = undefined;
  }
  // UCI has no request IDs. Drain the old bestmove before accepting new info.
  private drain(w: Worker) {
    this.draining = new Promise<void>((resolve) => {
      const done = (failed: boolean) => {
        clearTimeout(timer);
        if (failed) this.reset();
        this.draining = undefined;
        resolve();
      };
      const timer = setTimeout(() => done(true), 1000);
      w.onmessage = ({ data }) => {
        if (data.startsWith("bestmove")) done(false);
      };
      w.onerror = () => done(true);
      w.postMessage("stop");
    });
  }
  stop() {
    this.analysisRequestId++;
    this.cancel?.();
  }
  async analyze(
    fen: string,
    {
      depth = 18,
      multipv = 3,
      fast = false,
      matchDepth,
      timeoutMs,
      searchMoves,
    }: {
      depth?: number;
      multipv?: 1 | 2 | 3 | 5;
      searchMoves?: readonly string[];
      fast?: boolean;
      matchDepth?: number;
      timeoutMs?: number;
    } = {},
  ): Promise<Analysis> {
    this.stop();
    const id = this.analysisRequestId;
    const abort = () => new DOMException("Stopped", "AbortError");
    if (this.draining) await this.draining;
    if (id !== this.analysisRequestId) throw abort();
    const game = new Chess(fen);
    const target =
      matchDepth === undefined
        ? fast
          ? quickDepth
          : allowedDepth(depth)
        : Math.max(
            1,
            Math.min(allowedDepth(matchDepth), Math.floor(matchDepth)),
          );
    const count = fast ? 1 : Math.max(1, Math.min(5, Math.floor(multipv) || 1));
    const seconds =
      timeoutMs === undefined ? (fast ? 4 : 180) : timeoutMs / 1000;
    return new Promise((resolve, reject) => {
      const lines = new Map<number, Line>();
      let searching = false;
      const timer = setTimeout(() => finish(true), seconds * 1000);
      const cleanup = () => {
        clearTimeout(timer);
        this.cancel = undefined;
      };
      const finish = (timeout = false) => {
        if (id !== this.analysisRequestId) return;
        cleanup();
        if (timeout && this.worker) {
          if (searching) this.drain(this.worker);
          else this.reset();
        }
        const reached = lines.get(1)?.depth ?? 0;
        const limit =
          timeout || reached < target
            ? { reached, target, timeCapSeconds: timeout ? seconds : undefined }
            : undefined;
        resolve({
          mock: !reached,
          limit,
          lines: reached
            ? [...lines.values()].sort((a, b) => a.rank - b.rank)
            : game
                .moves({ verbose: true })
                .slice(0, count)
                .map((m, i) => ({ rank: i + 1, depth: 0, pv: [m.lan] })),
        });
      };
      try {
        const fresh = !this.worker;
        const worker = (this.worker ??= new Worker(
          "/engine/stockfish-19-lite-single.js",
        ));
        const send = (s: string) => worker.postMessage(s);
        const prepare = () => {
          send("setoption name MultiPV value " + count);
          send("isready");
        };
        this.cancel = () => {
          cleanup();
          if (searching) this.drain(worker);
          else if (fresh) this.reset();
          reject(abort());
        };
        worker.onerror = () => {
          if (id === this.analysisRequestId) {
            this.reset();
            finish();
          }
        };
        worker.onmessage = ({ data }: { data: string }) => {
          if (id !== this.analysisRequestId) return;
          if (data === "uciok") {
            console.info(
              "[2WinChess] Stockfish 19 WASM initialized in single-thread mode (lite-single build)",
            );
            prepare();
          } else if (data === "readyok" && !searching) {
            searching = true;
            send("position fen " + fen);
            send(
              "go depth " +
                target +
                (fast ? " movetime 140" : "") +
                (searchMoves?.length
                  ? " searchmoves " + searchMoves.join(" ")
                  : ""),
            );
          } else if (searching) {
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
          }
        };
        if (fresh) send("uci");
        else prepare();
      } catch {
        this.reset();
        finish();
      }
    });
  }
}
export const quickDepth = 10;

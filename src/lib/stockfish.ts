import { Chess } from "chess.js";
type Line = { rank: number; depth: number; score: string; pv: string[] };
type Analysis = { mock: boolean; lines: Line[] };
export class Stockfish {
  private cancel?: () => void;
  stop() {
    this.cancel?.();
  }
  analyze(
    fen: string,
    { depth = 14, multipv = 3 }: { depth?: number; multipv?: 1 | 2 | 3 } = {},
  ): Promise<Analysis> {
    this.stop();
    const game = new Chess(fen);
    const count = Math.max(1, Math.min(3, Math.floor(multipv) || 1));
    return new Promise((resolve, reject) => {
      let worker: Worker | undefined;
      const lines = new Map<number, Line>();
      const cleanup = () => {
        clearTimeout(timer);
        worker?.terminate();
        this.cancel = undefined;
      };
      const fallback = () => {
        cleanup();
        resolve({
          mock: true,
          lines: game
            .moves({ verbose: true })
            .slice(0, count)
            .map((m, i) => ({
              rank: i + 1,
              depth: 0,
              score: "Legal move",
              pv: [m.lan],
            })),
        });
      };
      const timer = setTimeout(fallback, 20000);
      this.cancel = () => {
        cleanup();
        reject(new DOMException("Stopped", "AbortError"));
      };
      try {
        worker = new Worker("/engine/stockfish-19-lite-single.js");
        worker.onerror = fallback;
        const send = (s: string) => worker?.postMessage(s);
        worker.onmessage = ({ data }: { data: string }) => {
          if (data === "uciok") {
            send("setoption name MultiPV value " + count);
            send("isready");
          }
          if (data === "readyok") {
            send("position fen " + fen);
            send(
              "go depth " + Math.max(1, Math.min(30, Math.floor(depth) || 14)),
            );
          }
          const match = data.match(
            /info depth (\d+).* multipv (\d+) score (cp|mate) (-?\d+).* pv (.+)/,
          );
          if (match) {
            const [, d, n, type, value, pv] = match;
            const score =
              type === "mate"
                ? "M" + value
                : (+value > 0 ? "+" : "") + (+value / 100).toFixed(2);
            lines.set(+n, {
              depth: +d,
              rank: +n,
              score,
              pv: pv.trim().split(" "),
            });
          }
          if (data.startsWith("bestmove")) {
            cleanup();
            resolve({
              mock: false,
              lines: [...lines.values()].sort((a, b) => a.rank - b.rank),
            });
          }
        };
        send("uci");
      } catch {
        fallback();
      }
    });
  }
}

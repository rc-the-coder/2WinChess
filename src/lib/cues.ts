import type { Preferences } from "./preferences";
import { Chess } from "chess.js";
// Short, non-musical synthesized impacts. The second impulse marks castling.
const sounds = {
  move: [390, 130, 0.08],
  capture: [225, 62, 0.15],
  check: [1020, 600, 0.19],
  castle: [430, 150, 0.08],
  promotion: [390, 1190, 0.22],
  illegal: [140, 65, 0.16],
  end: [550, 110, 0.36],
} as const;
export type Cue = keyof typeof sounds;
let context: AudioContext | undefined;
let last = "",
  time = -Infinity;
export function cueFor(san: string, fen: string, finished = false): Cue {
  if (finished || san.endsWith("#") || new Chess(fen).isGameOver())
    return "end";
  if (san.includes("=")) return "promotion";
  if (san.endsWith("+")) return "check";
  if (san.startsWith("O-O")) return "castle";
  return san.includes("x") ? "capture" : "move";
}
export function sound(cue: Cue, key: string, prefs: Preferences) {
  if (prefs.muted || typeof AudioContext === "undefined") return;
  const now = performance.now();
  if (key === last && now - time < 135) return;
  last = key;
  time = now;
  try {
    const audio = (context ??= new AudioContext());
    if (audio.state === "suspended") void audio.resume().catch(() => {});
    const [start, end, seconds] = sounds[cue];
    const factor =
      prefs.pack === "Glass" ? 1.8 : prefs.pack === "Soft" ? 0.72 : 1;
    for (const offset of cue === "castle" ? [0, 0.095] : [0]) {
      const at = audio.currentTime + offset,
        osc = audio.createOscillator(),
        gain = audio.createGain();
      osc.type =
        cue === "illegal"
          ? "sawtooth"
          : prefs.pack === "Wood"
            ? "triangle"
            : "sine";
      osc.frequency.setValueAtTime(start * factor, at);
      osc.frequency.exponentialRampToValueAtTime(
        end * factor,
        at + seconds * 0.65,
      );
      gain.gain.setValueAtTime(0.0001, at);
      gain.gain.exponentialRampToValueAtTime(
        prefs.pack === "Soft" ? 0.06 : 0.14,
        at + 0.004,
      );
      gain.gain.exponentialRampToValueAtTime(0.0001, at + seconds);
      osc.connect(gain).connect(audio.destination);
      osc.start(at);
      osc.stop(at + seconds);
    }
  } catch {
    /* Playback may be disabled by the browser. */
  }
}

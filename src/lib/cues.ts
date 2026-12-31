import type { Preferences, Pack } from "./preferences";
import { Chess } from "chess.js";
// Original pitch envelopes, rendered as short deterministic ticks.
const sounds = {
  move: [390, 130, 0.08],
  capture: [225, 62, 0.15],
  check: [1020, 600, 0.19],
  castle: [430, 150, 0.08],
  promotion: [390, 1190, 0.22],
  illegal: [140, 65, 0.16],
  hint: [570, 930, 0.12],
  solved: [620, 1540, 0.17],
  retry: [285, 185, 0.14],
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

type Sample = Cue | "stunning" | "critical";
const sampleRate = 48000;
const buffers = new Map<string, AudioBuffer>();
function tick(pack: Pack, cue: Cue) {
  const [start, end, seconds] = sounds[cue];
  const factor =
    pack === "Glass"
      ? 1.8
      : pack === "Soft"
        ? 0.72
        : pack === "Stone"
          ? 0.58
          : 1;
  const peak = pack === "Soft" ? 0.06 : 0.14;
  const buffer = new AudioBuffer({
    length: Math.ceil(seconds * sampleRate),
    sampleRate,
    numberOfChannels: 1,
  });
  const data = buffer.getChannelData(0);
  let phase = 0;
  for (let i = 0; i < data.length; i++) {
    const t = i / sampleRate;
    const pitch =
      start * Math.pow(end / start, Math.min(1, t / (seconds * 0.65)));
    phase = (phase + (pitch * factor) / sampleRate) % 1;
    const wave =
      pack === "Wood" || pack === "Stone"
        ? 1 - 4 * Math.abs(((phase + 0.25) % 1) - 0.5)
        : Math.sin(2 * Math.PI * phase);
    const envelope = t < 0.004 ? t / 0.004 : (seconds - t) / (seconds - 0.004);
    data[i] = wave * 0.0001 * Math.pow(peak / 0.0001, envelope);
  }
  return buffer;
}
function accent(pack: Pack, bass: boolean) {
  const duration = bass ? 0.48 : 0.29;
  const buffer = new AudioBuffer({
    length: Math.ceil(duration * sampleRate),
    sampleRate,
    numberOfChannels: 1,
  });
  const data = buffer.getChannelData(0);
  const tau =
    2 *
    Math.PI *
    (pack === "Glass"
      ? 1.35
      : pack === "Stone"
        ? 0.72
        : pack === "Soft"
          ? 0.88
          : 1);
  for (let i = 0; i < data.length; i++) {
    const t = i / sampleRate;
    const attack = (pack === "Soft" ? 0.52 : 1) * (1 - Math.exp(-t * 240));
    if (bass) {
      const phase = tau * (65 * t + 1.9 * (1 - Math.exp(-32 * t)));
      data[i] =
        0.21 *
        attack *
        Math.exp(-12 * t) *
        (Math.sin(phase) + 0.3 * Math.sin(2 * phase));
    } else {
      data[i] =
        0.068 *
        attack *
        Math.exp(-18 * t) *
        (Math.sin(tau * 710 * t) +
          0.25 * Math.exp(-15 * t) * Math.sin(tau * 1470 * t));
    }
  }
  return buffer;
}
function sample(pack: Pack, cue: Sample) {
  const key = pack + ":" + cue;
  let buffer = buffers.get(key);
  if (!buffer) {
    buffer =
      cue === "stunning" || cue === "critical"
        ? accent(pack, cue === "stunning")
        : tick(pack, cue);
    buffers.set(key, buffer);
  }
  return buffer;
}
const files = new Map<string, HTMLAudioElement>();
const names = (process.env.NEXT_PUBLIC_STUNNING_CLIPS ?? "")
  .split(",")
  .filter(Boolean);
export function preloadPack(pack: Pack) {
  if (typeof AudioBuffer === "undefined") return;
  for (const cue of Object.keys(sounds) as Cue[]) sample(pack, cue);
  sample(pack, "stunning");
  sample(pack, "critical");
  for (const name of names)
    if (!files.has(name))
      files.set(name, new Audio("/sounds/" + name + ".mp3"));
}
function play(pack: Pack, cue: Sample) {
  if (typeof AudioContext === "undefined") return;
  try {
    const audio = (context ??= new AudioContext());
    if (audio.state === "suspended") void audio.resume().catch(() => {});
    const buffer = sample(pack, cue);
    const sources = (
      cue === "castle" || cue === "solved" ? [0, 0.09] : [0]
    ).map((offset) => {
      const source = audio.createBufferSource();
      source.buffer = buffer;
      source.connect(audio.destination);
      source.start(audio.currentTime + offset);
      return source;
    });
    return () => sources.forEach((source) => source.stop());
  } catch {
    /* Audio may be unavailable. */
  }
}
export function muted(prefs: Preferences) {
  return prefs.muted || prefs.mutedPacks?.includes(prefs.pack);
}
export function sound(cue: Cue, key: string, prefs: Preferences) {
  if (muted(prefs)) return;
  const now = performance.now();
  if (key === last && now - time < 135) return;
  last = key;
  time = now;
  return play(prefs.pack, cue);
}

export function playRatingCue(
  tier: "8" | "9",
  prefs: Preferences,
  preview = false,
) {
  if (muted(prefs)) return;
  const stunning = tier === "9";
  const clips = stunning
    ? names.map(
        (name) =>
          (files.get(name)?.cloneNode() as HTMLAudioElement | undefined) ??
          new Audio("/sounds/" + name + ".mp3"),
      )
    : [];
  let stop: (() => void) | undefined;
  let cancelled = false;
  const fallback = () => {
    if (!cancelled && !stop)
      stop = play(prefs.pack, stunning ? "stunning" : "critical");
  };
  const timers = clips.map((clip) => {
    const bass = clip.src.endsWith("stunningBass.mp3");
    return setTimeout(
      () => {
        clip.volume = 0.35;
        clip.playbackRate =
          prefs.pack === "Stone" ? 0.85 : prefs.pack === "Glass" ? 1.15 : 1;
        void clip.play().catch(() => {
          if (bass) fallback();
        });
      },
      bass ? 410 : 0,
    );
  });
  if (!stunning || !names.includes("stunningBass")) {
    if (preview) fallback();
    else timers.push(setTimeout(fallback, stunning ? 410 : 110));
  }
  return () => {
    cancelled = true;
    timers.forEach(clearTimeout);
    clips.forEach((c) => c.pause());
    stop?.();
  };
}

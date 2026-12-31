import { useRef, useState, useEffect } from "react";
import { Mute, useSettings } from "./Preferences";
import { Board } from "../app/board";
import { packs, themes, type Preferences } from "../lib/preferences";
import { playRatingCue, sound, type Cue } from "../lib/cues";
export function Customization() {
  const { prefs, change, warning } = useSettings();
  const [cue, select] = useState<Cue | "stunning">("move");
  const stop = useRef<(() => void) | undefined>(undefined);
  useEffect(() => () => stop.current?.(), [prefs.muted, prefs.mutedPacks]);
  const muted = prefs.mutedPacks ?? [];
  return (
    <div className="custom">
      <div className="swatch">
        <Board
          miniature
          fen="4k3/ppp2q2/2n2b2/8/8/2N2B2/PPP2Q2/4K3 w - - 0 1"
        />
      </div>
      <div>
        <label>
          Piece set
          <select
            value={prefs.pieces}
            onChange={(e) =>
              change({ pieces: e.target.value as Preferences["pieces"] })
            }
          >
            <option>Classic</option>
            <option>Facet</option>
            <option>Arc</option>
          </select>
        </label>
        <label>
          Board theme
          <select
            value={prefs.theme}
            onChange={(e) =>
              change({ theme: e.target.value as Preferences["theme"] })
            }
          >
            {Object.keys(themes).map((t) => (
              <option key={t}>{t}</option>
            ))}
          </select>
        </label>
      </div>
      <label>
        Sound pack
        <select
          value={prefs.pack}
          onChange={(e) => {
            const pack = e.target.value as Preferences["pack"];
            change({ pack });
            sound("move", "preview:" + pack, { ...prefs, pack });
          }}
        >
          {packs.map((p) => (
            <option key={p}>{p}</option>
          ))}
        </select>
      </label>
      <div>
        <Mute />
      </div>
      <div className="packList">
        <label>
          Preview sound
          <select
            aria-label="Preview sound"
            value={cue}
            onChange={(e) => select(e.target.value as typeof cue)}
          >
            {Object.entries({
              move: "Move",
              capture: "Capture",
              check: "Check",
              castle: "Castle",
              end: "Game end",
              stunning: "Stunning",
            }).map(([key, name]) => (
              <option key={key} value={key}>
                {name}
              </option>
            ))}
          </select>
        </label>
        {packs.map((pack) => {
          const off = muted.includes(pack);
          return (
            <div className="row" key={pack}>
              <button
                className="packName"
                aria-pressed={prefs.pack === pack}
                onClick={() => change({ pack })}
              >
                {pack}
              </button>
              <button
                aria-label={"Preview " + pack}
                disabled={off || prefs.muted}
                onClick={() => {
                  stop.current?.();
                  const options = { ...prefs, pack };
                  stop.current =
                    cue === "stunning"
                      ? playRatingCue("9", options, true)
                      : sound(cue, "preview:" + pack + cue, options);
                }}
              >
                Preview
              </button>
              <button
                aria-label={(off ? "Unmute " : "Mute ") + pack}
                onClick={() =>
                  change({
                    mutedPacks: off
                      ? muted.filter((p) => p !== pack)
                      : [...muted, pack],
                  })
                }
              >
                {off ? "Unmute" : "Mute"}
              </button>
            </div>
          );
        })}
      </div>
      <p role="status">{warning || "Changes save automatically."}</p>
    </div>
  );
}

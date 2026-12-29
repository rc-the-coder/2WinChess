import { Mute, useSettings } from "./Preferences";
import { Board } from "../app/board";
import { themes, type Preferences } from "../lib/preferences";
import { sound } from "../lib/cues";
export function Customization() {
  const { prefs, change, warning } = useSettings();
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
          <option>Wood</option>
          <option>Glass</option>
          <option>Soft</option>
        </select>
      </label>
      <div>
        <Mute />
        <button
          disabled={prefs.muted}
          onClick={() => sound("capture", "preview", prefs)}
        >
          Test
        </button>
      </div>
      <p role="status">{warning || "Changes save automatically."}</p>
    </div>
  );
}

import { useSettings } from "./Preferences";
import type { DepthMode } from "../lib/analysis-cache";
import { useRef } from "react";
import { LockKeyhole, X } from "lucide-react";
import { tiers, engineEntitlement } from "../lib/engine-tier";
import { arrowModes, type Modes } from "../lib/arrows";
export function EngineControls({
  target,
  depth,
  setDepth,
  modes,
  change,
}: {
  target: number;
  depth: DepthMode;
  setDepth: (d: DepthMode) => void;
  modes: Modes;
  change: (m: Modes) => void;
}) {
  const { prefs, change: save } = useSettings();
  const hype = prefs.hypeFX !== false;
  const modal = useRef<HTMLDialogElement>(null),
    tier = engineEntitlement();
  return (
    <div className="engineControls">
      <div className="depthRow">
        <span>Free · Depth cap {tier.cap}</span>
        <div role="group" aria-label="Stockfish depth">
          <button
            aria-label="Auto depth"
            aria-pressed={depth === "auto"}
            onClick={() => setDepth("auto")}
          >
            Auto{depth === "auto" ? " " + target : ""}
          </button>
          {tier.depths.map((d) => (
            <button
              key={d}
              aria-label={"Depth " + d}
              aria-pressed={depth === d}
              onClick={() => setDepth(d)}
            >
              {d}
            </button>
          ))}
        </div>
        {target < tier.cap && (
          <button onClick={() => setDepth(tier.cap)}>Go deeper</button>
        )}
        <button className="locked" onClick={() => modal.current?.showModal()}>
          <LockKeyhole size={13} /> Premium 21–22
        </button>
      </div>
      <div className="arrowToggles">
        {(Object.keys(arrowModes) as (keyof Modes)[]).map((k) => (
          <button
            key={k}
            title={arrowModes[k].hint}
            aria-label={arrowModes[k].label + " arrows"}
            aria-pressed={modes[k]}
            onClick={() => change({ ...modes, [k]: !modes[k] })}
          >
            <span
              style={{ background: modes[k] ? arrowModes[k].color : undefined }}
            />
            {arrowModes[k].label}
          </button>
        ))}
        <button
          aria-pressed={hype}
          title="Spotlight standout moves. Plays even with device reduced motion on."
          onClick={() => save({ hypeFX: !hype })}
        >
          <span style={{ background: hype ? "var(--gold)" : undefined }} />
          Hype FX
        </button>
      </div>
      <dialog ref={modal} className="premium">
        <div className="row">
          <h2>Premium Engine</h2>
          <button
            aria-label="Close preview"
            onClick={() => modal.current?.close()}
          >
            <X size={17} />
          </button>
        </div>
        <h3>Free · $0</h3>
        <p>{tier.name} runs locally in this browser. Choose depth 18–20.</p>
        <h3>
          <LockKeyhole size={15} /> Premium · Pricing to be announced
        </h3>
        <p>Planned upgrades include depth 21–22 and cloud analysis.</p>
        <p>{tiers.premium.name}</p>
        <p>Preview only. Upgrades and cloud searches are unavailable.</p>
        <button className="dark" onClick={() => modal.current?.close()}>
          Continue with Stockfish 19
        </button>
      </dialog>
    </div>
  );
}

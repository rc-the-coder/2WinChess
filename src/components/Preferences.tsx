import {
  createContext,
  useState,
  useRef,
  useEffect,
  useContext,
  type ReactNode,
} from "react";
import { preferences, type Preferences } from "../lib/preferences";
import { request, type Identity } from "../lib/account";

import { Volume2, VolumeX } from "lucide-react";

const Settings = createContext<{
  prefs: Preferences;
  change: (next: Partial<Preferences>) => void;
  warning: string;
}>({ prefs: preferences(), change: () => {}, warning: "" });
export const useSettings = () => useContext(Settings);
export function PreferencesProvider({
  owner,
  identity,
  children,
}: {
  owner: string;
  identity: Identity;
  children: ReactNode;
}) {
  const [prefs, set] = useState(preferences()),
    [warning, warn] = useState("");
  const queue = useRef(Promise.resolve());
  const key = "2win:preferences:" + owner;
  useEffect(() => {
    if (!owner) return;
    try {
      set(
        preferences(
          identity.profile?.preferences ??
            JSON.parse(localStorage.getItem(key) ?? "{}"),
        ),
      );
    } catch {
      set(preferences());
    }
  }, [owner, identity, key]);
  function change(patch: Partial<Preferences>) {
    const next = { ...prefs, ...patch };
    set(next);
    if (!owner) return;
    try {
      localStorage.setItem(key, JSON.stringify(next));
    } catch {
      warn("Settings are temporary on this device.");
    }
    if (identity.profile) {
      queue.current = queue.current
        .then(async () => {
          await request("account", {
            action: "preferences",
            ownerKey: owner,
            preferences: next,
          });
          warn("");
        })
        .catch(() =>
          warn(
            "Settings saved locally. Check account sync and the preferences migration.",
          ),
        );
    }
  }
  return (
    <Settings.Provider value={{ prefs, change, warning }}>
      {children}
    </Settings.Provider>
  );
}
export function Mute() {
  const { prefs, change } = useSettings();
  return (
    <button
      className="mute"
      title={prefs.muted ? "Enable sounds" : "Mute sounds"}
      aria-label={prefs.muted ? "Enable sounds" : "Mute sounds"}
      aria-pressed={prefs.muted}
      onClick={() => change({ muted: !prefs.muted })}
    >
      {prefs.muted ? <VolumeX size={17} /> : <Volume2 size={17} />}
    </button>
  );
}

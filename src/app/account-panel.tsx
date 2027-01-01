import { useEffect, useRef, useState } from "react";
import { UserRound, X } from "lucide-react";
import { request, message, type Platform, type Identity } from "../lib/account";
import { ownerKey, hasGuest, migrateGuest } from "../lib/library";
import { Customization } from "../components/Customization";

export function AccountPanel({
  identity,
  onChange,
  openGame,
}: {
  onChange: (value: Identity) => void;
  identity: Identity;
  openGame: (value: string, month?: string) => Promise<void>;
}) {
  const [platform, select] = useState<Platform>("chesscom");
  const pendingPassword = useRef("");
  const dialog = useRef<HTMLDialogElement>(null);
  const [custom, customize] = useState(false);
  const [state, set] = useState(identity),
    [otp, code] = useState(false),
    [signup, register] = useState(false);
  const [busy, wait] = useState(false),
    [notice, say] = useState(""),
    [guest, offer] = useState(false),
    [month, date] = useState("");
  useEffect(() => {
    set(identity);
    if (identity.profile)
      hasGuest()
        .then(offer)
        .catch(() => {});
  }, [identity]);
  const p = state.profile;
  async function run(fn: () => Promise<void>) {
    wait(true);
    say("");
    try {
      await fn();
    } catch (e) {
      say(message(e));
    } finally {
      wait(false);
    }
  }
  function action(action: string, data: Record<string, unknown> = {}) {
    return run(async () => {
      const next = await request<
        Identity & { challenge?: boolean; confirm?: boolean }
      >("account", { action, ...data });
      if (next.confirm) {
        say("Check your inbox to confirm your address, then sign in.");
        register(false);
        return;
      }
      if (next.challenge) {
        pendingPassword.current =
          action === "signup" ? String(data.password) : "";
        code(true);
        return;
      }
      pendingPassword.current = "";
      if (next.profile?.userId !== p?.userId) {
        try {
          localStorage.setItem("2win:identity", String(Date.now()));
        } catch {
          /* storage can be disabled independently of cookies */
        }
        if (next.profile) {
          let guest;
          try {
            guest = JSON.parse(
              localStorage.getItem("2win:preferences:" + ownerKey()) || "null",
            );
          } catch {}
          if (guest)
            try {
              await request("account", {
                action: "preferences",
                ownerKey: ownerKey(next.profile),
                preferences: { ...guest, ...next.profile.preferences },
              });
            } catch {
              try {
                sessionStorage.setItem(
                  "2win:syncWarning",
                  "Signed in. Guest settings could not sync.",
                );
              } catch {}
            }
        }
        location.replace(
          /^\/[a-z-]*$/.test(location.pathname) ? location.pathname : "/",
        );
        return;
      }
      onChange(next);
      set(next);
      code(false);
    });
  }
  return (
    <>
      <button
        className="account"
        aria-label="Account"
        onClick={() => {
          customize(false);
          dialog.current?.showModal();
        }}
      >
        <UserRound size={17} />
        {p ? "Profile" : state.configured ? "Sign in" : "Account"}
      </button>
      <dialog
        ref={dialog}
        className="accountDialog"
        onClose={() => customize(false)}
      >
        <div className="row">
          <h2>
            {custom
              ? "Customize"
              : otp
                ? "Check your email"
                : p
                  ? "Your profile"
                  : signup
                    ? "Create account"
                    : "Sign in"}
          </h2>
          <button
            aria-label="Close account"
            onClick={() => dialog.current?.close()}
          >
            <X size={18} />
          </button>
        </div>
        {!otp && (
          <div className="panelTabs">
            <button aria-pressed={!custom} onClick={() => customize(false)}>
              Account
            </button>
            <button aria-pressed={custom} onClick={() => customize(true)}>
              Customize
            </button>
          </div>
        )}
        {custom ? (
          <Customization />
        ) : (
          <fieldset disabled={busy}>
            {otp ? (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  action("verify", {
                    password: pendingPassword.current || undefined,
                    code: new FormData(e.currentTarget).get("code"),
                  });
                }}
              >
                <p>
                  {pendingPassword.current
                    ? "Enter the six-digit code from 2WinChess to verify your email and create your account."
                    : "Enter the six-digit code sent to your account."}{" "}
                  It expires in ten minutes.
                </p>
                <input
                  required
                  name="code"
                  aria-label="Verification code"
                  autoComplete="one-time-code"
                  inputMode="numeric"
                  pattern="[0-9]{6}"
                  maxLength={6}
                />
                <button className="dark">Verify</button>
                <button
                  type="button"
                  onClick={() => {
                    pendingPassword.current = "";
                    code(false);
                  }}
                >
                  Cancel
                </button>
              </form>
            ) : p ? (
              <>
                <p>
                  {p.email} &middot; {p.premium ? "Premium" : "Free"}
                </p>
                <button
                  disabled={!state.resend}
                  onClick={() => action("toggle")}
                >
                  {p.twoFactorEnabled ? "Disable" : "Enable"} email 2FA
                </button>
                <button onClick={() => action("logout")}>Sign out</button>
                {!state.resend && (
                  <p>Configure Resend to enable email codes.</p>
                )}
                {guest && (
                  <button
                    onClick={() =>
                      run(async () => {
                        await migrateGuest(p);
                        location.reload();
                      })
                    }
                  >
                    Move guest history and progress into this account
                  </button>
                )}
                <h3>Tracked profiles</h3>
                <p>
                  Independent tool. Unaffiliated with Chess.com or Lichess.
                  Tracking uses public games only.
                </p>
                <form
                  className="row trackerForm"
                  onSubmit={(e) => {
                    e.preventDefault();
                    action("track", {
                      platform,
                      username: new FormData(e.currentTarget).get("username"),
                    });
                  }}
                >
                  <select
                    aria-label="Platform"
                    value={platform}
                    onChange={(e) => select(e.target.value as Platform)}
                  >
                    <option value="chesscom">Chess.com</option>
                    <option value="lichess">Lichess</option>
                  </select>
                  <input
                    name="username"
                    aria-label={
                      platform === "lichess"
                        ? "Lichess username"
                        : "Chess.com username"
                    }
                    placeholder="Username"
                    required
                  />
                  <button className="dark">Track</button>
                </form>
                <label>
                  Chess.com archive month (blank for latest)
                  <input
                    type="month"
                    value={month}
                    onChange={(e) => date(e.target.value)}
                  />
                </label>
                {p.tracked.map(
                  ({ platform, usernameLower: name, isPrimary }) => (
                    <div className="tracked" key={platform + name}>
                      <h3>
                        {platform === "lichess" ? "Lichess" : "Chess.com"} /{" "}
                        {name} {isPrimary ? "★ Primary" : ""}
                      </h3>
                      <button
                        onClick={() =>
                          run(async () => {
                            await openGame(
                              platform === "lichess" ? "lichess:" + name : name,
                              month,
                            );
                            dialog.current?.close();
                          })
                        }
                      >
                        Sync & review
                      </button>
                      {!isPrimary && (
                        <button
                          onClick={() =>
                            action("primary", { platform, username: name })
                          }
                        >
                          Make primary
                        </button>
                      )}
                      <button
                        onClick={() =>
                          action("remove", { platform, username: name })
                        }
                      >
                        Untrack
                      </button>
                    </div>
                  ),
                )}
              </>
            ) : !state.configured ? (
              <p>
                Guest play is available. Sign-in is unavailable on this
                deployment.
              </p>
            ) : (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  action(
                    signup ? "signup" : "login",
                    Object.fromEntries(new FormData(e.currentTarget)),
                  );
                }}
              >
                <label>
                  Email
                  <input
                    required
                    name="email"
                    type="email"
                    autoComplete="email"
                  />
                </label>
                <label>
                  Password
                  <input
                    required
                    minLength={8}
                    maxLength={128}
                    name="password"
                    type="password"
                    autoComplete={signup ? "new-password" : "current-password"}
                  />
                </label>
                <button className="dark">
                  {signup ? "Sign up" : "Sign in"}
                </button>
                <button
                  disabled={state.signupEnabled === false}
                  type="button"
                  onClick={() => {
                    register(!signup);
                    say("");
                  }}
                >
                  {signup ? "Back to sign in" : "Create account"}
                </button>
              </form>
            )}
          </fieldset>
        )}
        {!custom && state.missing?.length ? (
          <p>
            {state.configured ? "Some account features are unavailable. " : ""}
            Missing server settings: {state.missing.join(", ")}.
          </p>
        ) : null}
        {!custom && state.testSender && (
          <p>
            Resend is using a test sender. Only the Resend account owner can
            receive verification codes.
          </p>
        )}
        <p role="status">{busy ? "Working…" : notice}</p>
      </dialog>
    </>
  );
}

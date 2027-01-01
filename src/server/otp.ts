import { credentials, accountStatus } from "./account-config";
import { createClient } from "@supabase/supabase-js";
import { randomInt, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import {
  authUrl,
  db,
  flags,
  hash,
  secret,
  Problem,
  required,
  issue,
  resend,
} from "./session";
function signupCredentials() {
  const key = credentials.SUPABASE_SECRET_KEY;
  if (!authUrl || !key)
    throw new Problem(
      "Signup requires SUPABASE_URL and SUPABASE_SECRET_KEY.",
      503,
    );
  const publicKey = credentials.SUPABASE_PUBLISHABLE_KEY;
  if (
    key.startsWith("sb_publishable_") ||
    key === publicKey ||
    (publicKey?.startsWith("sb_publishable_") &&
      key === "sb_secret_" + publicKey.slice("sb_publishable_".length))
  )
    throw new Problem(
      "SUPABASE_SECRET_KEY must be the separate server secret from Supabase. Check the entire key, including its suffix.",
      503,
    );
  return { authUrl, key };
}
function signupAdmin() {
  const { authUrl, key } = signupCredentials();
  return createClient(authUrl, key, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
    global: {
      fetch: (url, options) =>
        fetch(url, {
          ...options,
          cache: "no-store",
          redirect: "error",
          signal: AbortSignal.timeout(10000),
        }),
    },
  }).auth.admin;
}

// Map only known provider errors. Never send provider responses or keys to the browser.
function signupError(error: { status?: number; code?: string } | null) {
  if (
    error?.status === 401 ||
    error?.status === 403 ||
    error?.code === "not_admin"
  )
    return new Problem(
      "Supabase rejected the server key. Check that SUPABASE_SECRET_KEY belongs to the project in SUPABASE_URL.",
      503,
    );
  if (error?.code === "email_exists" || error?.code === "user_already_exists")
    return new Problem(
      "This email already has an account. Sign in instead.",
      409,
    );
  if (error?.code === "weak_password")
    return new Problem(
      "Supabase rejected this password. Restart signup with a stronger password.",
    );
  if (error?.code === "email_address_invalid")
    return new Problem(
      "Supabase rejected this email address. Check it and restart signup.",
    );
  if (error?.status === 0)
    throw new Problem(
      "The server could not reach Supabase Auth. Check the connection and restart signup.",
      503,
    );
  if (error?.status === 429)
    return new Problem(
      "Supabase is rate limiting requests. Wait before restarting signup.",
      429,
    );
  return new Problem(
    "Supabase Auth could not complete signup. Check the project's Auth logs before retrying.",
    503,
  );
}

export async function challenge(
  uid: string,
  email: string,
  purpose: "signup" | "login" | "enable" | "disable",
) {
  if (!resend) throw new Problem("Email codes need Resend configuration.", 503);
  if (purpose === "signup") signupCredentials();
  const code = randomInt(1000000).toString().padStart(6, "0"),
    ticket = secret();
  await db().begin(async (tx) => {
    if (purpose === "signup") {
      await tx`delete from twin.challenges where purpose='signup' and expires<now()`;
      const result =
        await tx`insert into twin.challenges(signup_email,ticket_hash,code_hash,purpose) values(${email},${hash(ticket)},${hash(ticket + code)},'signup')
on conflict(signup_email) do update set ticket_hash=excluded.ticket_hash,code_hash=excluded.code_hash,expires=excluded.expires,attempts=0
where twin.challenges.expires<=now()+interval '9 minutes' returning ticket_hash`;
      if (!result.length)
        throw new Problem(
          "Wait a minute before requesting another signup code.",
          429,
        );
      return;
    }
    const [p] =
      await tx`update twin.profiles set last_sent=now() where user_id=${uid} and (last_sent is null or last_sent<now()-interval '60 seconds') returning user_id`;
    if (!p)
      throw new Problem("Wait one minute before requesting another code.", 429);
    await tx`insert into twin.challenges(user_id,ticket_hash,code_hash,purpose) values(${uid},${hash(ticket)},${hash(ticket + code)},${purpose})
 on conflict(user_id) do update set ticket_hash=excluded.ticket_hash,code_hash=excluded.code_hash,purpose=excluded.purpose,expires=excluded.expires,attempts=0`;
  });
  const r = await fetch("https://api.resend.com/emails", {
    method: "POST",
    signal: AbortSignal.timeout(10000),
    headers: {
      Authorization: "Bearer " + credentials.RESEND_API_KEY,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      from: credentials.RESEND_FROM,
      to: [email],
      subject:
        purpose === "signup"
          ? "Welcome to 2WinChess - verify your email"
          : "2WinChess verification code",
      html:
        purpose === "signup"
          ? `<div style="background:#14161a;color:#f5f5f5;padding:32px;font-family:Arial,sans-serif;border-radius:16px;max-width:480px"><strong style="color:#facc15;font-size:22px">2WinChess</strong><h1 style="font-size:24px">Verify your email</h1><p>Welcome! Enter this code in the signup window to start reviewing your games and training your missed moves.</p><p style="font-size:32px;letter-spacing:6px;color:#facc15;font-weight:bold">${code}</p><p>This code expires in 10 minutes. Never share it.</p><p style="color:#bfc2c8">If you didn't request a 2WinChess account, ignore this email.</p></div>`
          : `<div style="background:#14161a;color:#f5f5f5;padding:32px;font-family:Arial,sans-serif;border-radius:16px;max-width:480px"><strong style="color:#facc15;font-size:22px">2WinChess</strong><h1 style="font-size:24px">Confirm your request</h1><p>Enter this code to ${purpose === "login" ? "sign in" : purpose + " two-factor authentication"}.</p><p style="font-size:32px;letter-spacing:6px;color:#facc15;font-weight:bold">${code}</p><p>This code expires in 10 minutes. Never share it. If you did not request this, ignore this email.</p></div>`,
      text:
        purpose === "signup"
          ? "Welcome to 2WinChess!\n\nYour verification code is " +
            code +
            ". Enter it on the signup screen within 10 minutes to start reviewing games and training your missed moves. Never share this code. If you did not request an account, ignore this email.\n\nThe 2WinChess team"
          : "Your code to " +
            (purpose === "login"
              ? "sign in"
              : purpose + " two-factor authentication") +
            " is " +
            code +
            ". It expires in 10 minutes.",
    }),
  });
  if (!r.ok && r.status === 403)
    throw new Problem(
      accountStatus.testSender
        ? "Resend test mode can only send to the account owner. Configure a verified sender domain."
        : "Resend rejected the sender. Check the verified domain and API key permissions.",
      503,
    );
  if (!r.ok)
    throw new Problem("Email delivery failed. Try again in a minute.", 503);
  (await cookies()).set("twin_ticket", ticket, { ...flags, maxAge: 600 });
  return { challenge: true, signup: purpose === "signup" };
}
export async function verify(code: string, password?: unknown) {
  const jar = await cookies(),
    ticket = jar.get("twin_ticket")?.value;
  if (!ticket) throw new Problem("Code expired. Start again.");
  const sql = db();
  const [c] =
    await sql`update twin.challenges set attempts=attempts+1 where ticket_hash=${hash(ticket)} and attempts<5 and expires>now() returning *`;
  if (
    !c ||
    !timingSafeEqual(Buffer.from(c.code_hash), Buffer.from(hash(ticket + code)))
  )
    throw new Problem("Invalid or expired code.", 401);
  if (
    c.purpose === "signup" &&
    (typeof password !== "string" ||
      password.length < 8 ||
      password.length > 128)
  )
    throw new Problem("Restart signup to set your password.");
  if (
    c.purpose !== "signup" &&
    c.purpose !== "login" &&
    (await required()).user_id !== c.user_id
  )
    throw new Problem("Sign in again.", 401);
  const used =
    await sql`delete from twin.challenges where ticket_hash=${hash(ticket)} and expires>now() returning user_id`;
  if (!used.length) throw new Problem("Code already used.");
  jar.delete("twin_ticket");
  if (c.purpose === "signup") {
    const { data, error } = await signupAdmin().createUser({
      email: c.signup_email,
      password: password as string,
      email_confirm: true,
    });
    if (error || !data.user) {
      throw signupError(error);
    }
    await sql`insert into twin.profiles(user_id,email) values(${data.user.id},${c.signup_email}) on conflict do nothing`;
    await issue(data.user.id, false);
    return;
  }
  if (c.purpose === "login") await issue(c.user_id, true);
  else {
    await sql.begin(async (tx) => {
      await tx`update twin.profiles set two_factor_enabled=${c.purpose === "enable"} where user_id=${c.user_id}`;
      await tx`delete from twin.sessions where user_id=${c.user_id}`;
    });
    await issue(c.user_id, c.purpose === "enable");
  }
}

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
const adminKey =
  process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY;
export async function challenge(
  uid: string,
  email: string,
  purpose: "signup" | "login" | "enable" | "disable",
) {
  if (!resend) throw new Problem("Email codes need Resend configuration.", 503);
  const code = randomInt(1000000).toString().padStart(6, "0"),
    ticket = secret();
  await db().begin(async (tx) => {
    if (purpose === "signup") {
      if (!adminKey)
        throw new Problem(
          "Signup requires the server Supabase secret key.",
          503,
        );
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
      Authorization: "Bearer " + process.env.RESEND_API_KEY,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      from: process.env.RESEND_FROM,
      to: [email],
      subject:
        purpose === "signup"
          ? "Welcome to 2WinChess - verify your email"
          : "2WinChess verification code",
      html:
        purpose === "signup"
          ? `<div style="background:#14161a;color:#f5f5f5;padding:32px;font-family:Arial,sans-serif;border-radius:16px;max-width:480px"><strong style="color:#facc15;font-size:22px">2WinChess</strong><h1 style="font-size:24px">Verify your email</h1><p>Welcome! Enter this code in the signup window to start reviewing your games and training your missed moves.</p><p style="font-size:32px;letter-spacing:6px;color:#facc15;font-weight:bold">${code}</p><p>This code expires in 10 minutes. Never share it.</p><p style="color:#bfc2c8">If you didn't request a 2WinChess account, ignore this email.</p></div>`
          : undefined,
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
    const { auth } = createClient(authUrl!, adminKey!, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { data, error } = await auth.admin.createUser({
      email: c.signup_email,
      password: password as string,
      email_confirm: true,
    });
    if (error || !data.user)
      throw new Problem(
        "Unable to create account. Try signing in if already registered, or restart signup with a stronger password.",
      );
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

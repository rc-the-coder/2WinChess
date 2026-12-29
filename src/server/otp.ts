import { randomInt, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import {
  db,
  flags,
  hash,
  secret,
  Problem,
  required,
  issue,
  resend,
} from "./session";
export async function challenge(
  uid: string,
  email: string,
  purpose: "login" | "enable" | "disable",
) {
  if (!resend) throw new Problem("Email codes need Resend configuration.", 503);
  const code = randomInt(1000000).toString().padStart(6, "0"),
    ticket = secret();
  await db().begin(async (tx) => {
    const [p] =
      await tx`update twin.profiles set last_sent=now() where user_id=${uid} and (last_sent is null or last_sent<now()-interval '60 seconds') returning user_id`;
    if (!p)
      throw new Problem("Wait one minute before requesting another code.", 429);
    await tx`insert into twin.challenges(user_id,ticket_hash,code_hash,purpose) values(${uid},${hash(ticket)},${hash(ticket + code)},${purpose})
 on conflict(user_id) do update set ticket_hash=excluded.ticket_hash,code_hash=excluded.code_hash,purpose=excluded.purpose,expires=excluded.expires,attempts=0`;
  });
  const r = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: "Bearer " + process.env.RESEND_API_KEY,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      from: process.env.RESEND_FROM,
      to: [email],
      subject: "2WinChess verification code",
      text:
        "Your code to " +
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
  return { challenge: true };
}
export async function verify(code: string) {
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
  if (c.purpose !== "login" && (await required()).user_id !== c.user_id)
    throw new Problem("Sign in again.", 401);
  const used =
    await sql`delete from twin.challenges where ticket_hash=${hash(ticket)} and expires>now() returning user_id`;
  if (!used.length) throw new Problem("Code already used.");
  jar.delete("twin_ticket");
  if (c.purpose === "login") await issue(c.user_id, true);
  else {
    await sql.begin(async (tx) => {
      await tx`update twin.profiles set two_factor_enabled=${c.purpose === "enable"} where user_id=${c.user_id}`;
      await tx`delete from twin.sessions where user_id=${c.user_id}`;
    });
    await issue(c.user_id, c.purpose === "enable");
  }
}

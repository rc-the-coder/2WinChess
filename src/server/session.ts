import postgres from "postgres";
import { createHash, randomBytes } from "node:crypto";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { ZodError } from "zod";
import type { Identity } from "../lib/account";

let client: ReturnType<typeof postgres> | undefined;
export function db() {
  if (!process.env.DATABASE_URL)
    throw new Problem("Account storage is not configured.", 503);
  return (client ??= postgres(process.env.DATABASE_URL, {
    max: 3,
    prepare: false,
    idle_timeout: 15,
    ssl:
      new URL(process.env.DATABASE_URL).hostname === "127.0.0.1" ? false : true,
  }));
}
export class Problem extends Error {
  constructor(
    message: string,
    public status = 400,
  ) {
    super(message);
  }
}
export function failure(e: unknown) {
  if (e instanceof Problem)
    return NextResponse.json({ error: e.message }, { status: e.status });
  if (e instanceof ZodError)
    return NextResponse.json(
      { error: "Check the submitted fields." },
      { status: 400 },
    );
  return NextResponse.json(
    { error: "Service unavailable. Check your configuration and try again." },
    { status: 503 },
  );
}
export function checkOrigin(req: Request) {
  const origin = req.headers.get("origin");
  const host = req.headers.get("host");
  if (
    !host ||
    (origin !== "https://" + host &&
      !(
        origin === "http://" + host &&
        /^(localhost|127\.0\.0\.1)(:\d+)?$/.test(host)
      )) ||
    req.headers.get("content-type") !== "application/json"
  )
    throw new Problem("Invalid request.", 403);
}
export const configured = !!(
  process.env.DATABASE_URL &&
  process.env.SUPABASE_URL &&
  process.env.SUPABASE_PUBLISHABLE_KEY
);
export const resend = !!(process.env.RESEND_API_KEY && process.env.RESEND_FROM);
export const hash = (text: string) =>
  createHash("sha256").update(text).digest("hex");
export const secret = () => randomBytes(32).toString("hex");
export const cookie = "twin_session";
export const flags = {
  httpOnly: true,
  secure: process.env.NODE_ENV === "production",
  sameSite: "lax" as const,
  path: "/",
};
export async function current() {
  const token = (await cookies()).get(cookie)?.value;
  if (!configured || !token) return;
  const [p] =
    await db()`select p.* from twin.sessions s join twin.profiles p using(user_id) where token_hash=${hash(token)} and expires>now()`;
  return p;
}
export async function required() {
  const p = await current();
  if (!p) throw new Problem("Sign in again.", 401);
  return p;
}
export async function identity(): Promise<Identity> {
  const p = await current();
  if (!p) return { configured, resend };
  const tracked =
    await db()`select username_lower as "usernameLower",is_primary as "isPrimary" from twin.tracked_chesscom_accounts where user_id=${p.user_id} order by is_primary desc,username_lower`;
  return {
    configured,
    resend,
    profile: {
      userId: p.user_id,
      email: p.email,
      preferences: p.preferences,
      twoFactorEnabled: p.two_factor_enabled,
      chesscomUsername: tracked.find((t) => t.isPrimary)?.usernameLower,
      tracked: tracked.map((t) => ({
        usernameLower: t.usernameLower,
        isPrimary: t.isPrimary,
      })),
    },
  };
}
export async function issue(uid: string, verified: boolean) {
  const token = secret(),
    sql = db();
  await sql.begin(async (tx) => {
    const [p] =
      await tx`select two_factor_enabled from twin.profiles where user_id=${uid} for update`;
    if (!p || p.two_factor_enabled !== verified)
      throw new Problem("Sign in again.", 401);
    await tx`delete from twin.sessions where user_id=${uid} and expires<=now()`;
    await tx`insert into twin.sessions(token_hash,user_id) values (${hash(token)},${uid})`;
  });
  (await cookies()).set(cookie, token, { ...flags, maxAge: 1209600 });
}

import { databaseUrl } from "./database-url";
import { readFileSync } from "node:fs";
import { profileSettings } from "../lib/preferences";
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
  if (client) return client;
  const url = databaseUrl(process.env.DATABASE_URL),
    host = new URL(url).hostname;
  return (client = postgres(url, {
    max: process.env.DATABASE_POOL_SIZE === "1" ? 1 : 3,
    prepare: false,
    idle_timeout: 15,
    ssl: ["127.0.0.1", "localhost"].includes(host)
      ? false
      : host.endsWith(".pooler.supabase.com")
        ? {
            ca: readFileSync(
              process.cwd() + "/src/server/supabase-ca.crt",
              "utf8",
            ),
            rejectUnauthorized: true,
          }
        : true,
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
  if (e instanceof Error && "code" in e) {
    if (e.code === "28P01")
      return NextResponse.json(
        { error: "Account database login failed. Check DATABASE_URL." },
        { status: 503 },
      );
    if (["42P01", "42703"].includes(String(e.code)))
      return NextResponse.json(
        { error: "Account storage needs the latest Supabase SQL migrations." },
        { status: 503 },
      );
  }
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
export const authUrl =
  process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL;
export const authKey =
  process.env.SUPABASE_PUBLISHABLE_KEY ||
  process.env.SUPABASE_ANON_KEY ||
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
export const configured = !!(process.env.DATABASE_URL && authUrl && authKey);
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
    await db()`select 'chesscom' as platform,username_lower as "usernameLower",is_primary as "isPrimary" from twin.tracked_chesscom_accounts where user_id=${p.user_id} union all select 'lichess',username_lower,is_primary from twin.tracked_lichess_accounts where user_id=${p.user_id} order by 1,3 desc,2`;
  return {
    configured,
    resend,
    profile: {
      userId: p.user_id,
      email: p.email,
      preferences: profileSettings(p.preferences),
      premium: p.preferences?.premium === true,
      lichessUsername: tracked.find(
        (t) => t.platform === "lichess" && t.isPrimary,
      )?.usernameLower,
      twoFactorEnabled: p.two_factor_enabled,
      chesscomUsername: tracked.find(
        (t) => t.platform === "chesscom" && t.isPrimary,
      )?.usernameLower,
      tracked: tracked.map((t) => ({
        platform: t.platform,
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

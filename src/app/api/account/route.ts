import { createClient } from "@supabase/supabase-js";
import { cookies } from "next/headers";
import { z } from "zod";
import {
  checkOrigin,
  configured,
  cookie,
  db,
  failure,
  hash,
  identity,
  issue,
  Problem,
  required,
} from "../../../server/session";
import { challenge, verify } from "../../../server/otp";
import { preferences } from "../../../lib/preferences";
export async function GET() {
  try {
    return Response.json(await identity(), {
      headers: { "Cache-Control": "private, no-store" },
    });
  } catch (e) {
    return failure(e);
  }
}
export async function POST(req: Request) {
  try {
    checkOrigin(req);
    const body = await req.json();
    const { action } = body;
    if (!configured)
      throw new Problem("Configure Supabase to use accounts.", 503);
    const sql = db();
    if (action === "logout") {
      const jar = await cookies();
      await sql`delete from twin.sessions where token_hash=${hash(jar.get(cookie)?.value ?? "")}`;
      jar.delete(cookie);
      jar.delete("twin_ticket");
    } else if (action === "verify") {
      await verify(
        z
          .string()
          .regex(/^\d{6}$/)
          .parse(body.code),
      );
    } else if (action === "login" || action === "signup") {
      const credentials = z
        .object({ email: z.email(), password: z.string().min(8).max(128) })
        .parse(body);
      const { auth } = createClient(
        process.env.SUPABASE_URL!,
        process.env.SUPABASE_PUBLISHABLE_KEY!,
        {
          auth: {
            persistSession: false,
            autoRefreshToken: false,
            detectSessionInUrl: false,
          },
        },
      );
      const { data, error } =
        action === "signup"
          ? await auth.signUp(credentials)
          : await auth.signInWithPassword(credentials);
      if (error)
        throw new Problem(
          action === "signup"
            ? "Unable to register. Check your email and password."
            : "Sign-in failed. Check your credentials and confirm your email.",
          401,
        );
      if (!data.session || !data.user?.email)
        return Response.json({ confirm: true });
      const { id, email } = data.user;
      const [p] =
        await sql`insert into twin.profiles(user_id,email) values(${id},${email}) on conflict(user_id) do update set email=excluded.email returning *`;
      if (p.two_factor_enabled)
        return Response.json(await challenge(id, email, "login"));
      await issue(id, false);
    } else {
      const p = await required();
      if (action === "preferences") {
        if (body.ownerKey !== "user:" + p.user_id)
          throw new Problem("Account changed.", 409);
        const settings = preferences(body.preferences);
        await sql`update twin.profiles set preferences=${sql.json(settings)} where user_id=${p.user_id}`;
        return Response.json({ ok: true });
      }
      if (action === "toggle")
        return Response.json(
          await challenge(
            p.user_id,
            p.email,
            p.two_factor_enabled ? "disable" : "enable",
          ),
        );
      if (!["track", "primary", "remove"].includes(action))
        throw new Problem("Unknown action.");
      const name = z
        .string()
        .trim()
        .toLowerCase()
        .regex(/^[a-z0-9_-]{2,50}$/)
        .parse(body.username);
      const uid = p.user_id;
      await sql.begin(async (tx) => {
        await tx`select user_id from twin.profiles where user_id=${uid} for update`;
        if (action === "remove")
          await tx`delete from twin.tracked_chesscom_accounts where user_id=${uid} and username_lower=${name}`;
        else
          await tx`insert into twin.tracked_chesscom_accounts(user_id,username_lower) values(${uid},${name}) on conflict do nothing`;
        if (action === "primary")
          await tx`update twin.tracked_chesscom_accounts set is_primary=false where user_id=${uid}`;
        await tx`update twin.tracked_chesscom_accounts set is_primary=true where user_id=${uid} and username_lower=(select username_lower from twin.tracked_chesscom_accounts where user_id=${uid} order by is_primary desc,(username_lower=${name}) desc,username_lower limit 1)`;
      });
    }
    return GET();
  } catch (e) {
    return failure(e);
  }
}

import { createClient } from "@supabase/supabase-js";
import { cookies } from "next/headers";
import { z } from "zod";
import {
  authUrl,
  authKey,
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
import { profileSettings, preferences } from "../../../lib/preferences";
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
        body.password,
      );
    } else if (action === "login" || action === "signup") {
      const credentials = z
        .object({ email: z.email(), password: z.string().min(8).max(128) })
        .parse(body);
      if (action === "signup")
        return Response.json(
          await challenge("", credentials.email.toLowerCase(), "signup"),
        );
      const { auth } = createClient(authUrl!, authKey!, {
        auth: {
          persistSession: false,
          autoRefreshToken: false,
          detectSessionInUrl: false,
        },
      });
      const { data, error } = await auth.signInWithPassword(credentials);
      if (error)
        throw new Problem(
          "Sign-in failed. Check your credentials and confirm your email.",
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
        const {
          theme: board_theme,
          pieces: piece_set,
          pack: sound_pack,
          ...rest
        } = preferences({
          ...profileSettings(p.preferences),
          ...profileSettings(body.preferences ?? {}),
        });
        const settings = { board_theme, piece_set, sound_pack, ...rest };
        await sql`update twin.profiles set preferences=preferences || ${sql.json(settings)}::jsonb where user_id=${p.user_id}`;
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
      const platform = z
        .enum(["lichess", "chesscom"])
        .default("chesscom")
        .parse(body.platform);
      const table =
        platform === "lichess"
          ? "twin.tracked_lichess_accounts"
          : "twin.tracked_chesscom_accounts";
      const name = z
        .string()
        .trim()
        .toLowerCase()
        .regex(
          platform === "lichess"
            ? /^[a-z][a-z0-9_-]{1,29}$/
            : /^[a-z0-9][a-z0-9_-]{1,49}$/,
        )
        .parse(body.username);
      const uid = p.user_id;
      await sql.begin(async (tx) => {
        await tx`select user_id from twin.profiles where user_id=${uid} for update`;
        if (action === "remove")
          await tx`delete from ${tx(table)} where user_id=${uid} and username_lower=${name}`;
        else
          await tx`insert into ${tx(table)}(user_id,username_lower) values(${uid},${name}) on conflict do nothing`;
        if (action === "primary")
          await tx`update ${tx(table)} set is_primary=false where user_id=${uid}`;
        await tx`update ${tx(table)} set is_primary=true where user_id=${uid} and username_lower=(select username_lower from ${tx(table)} where user_id=${uid} order by is_primary desc,(username_lower=${name}) desc,username_lower limit 1)`;
      });
    }
    return GET();
  } catch (e) {
    return failure(e);
  }
}
